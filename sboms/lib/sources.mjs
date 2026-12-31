import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isTransientGhError } from "../../project/lib/github.mjs";

const PAGE_SIZE = 100;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One GET request through the gh CLI. HTTP 404 gives undefined. */
async function githubGet(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const output = execFileSync("gh", ["api", "--method", "GET", path], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return JSON.parse(output);
    } catch (error) {
      if (`${error.stderr}`.includes("HTTP 404")) {
        return undefined;
      }
      if (attempt === 4 || !isTransientGhError(error.stderr)) {
        throw error;
      }
      await wait(5000 * attempt);
    }
  }
}

/** The bytes behind a registry.npmjs.org URL. HTTP 404 gives undefined. */
async function npmGet(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
      if (response.status === 404) {
        return undefined;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 4) {
        throw new Error(`GET ${url} failed: ${error.message}`);
      }
      await wait(5000 * attempt);
    }
  }
}

/**
 * Checks a release asset and keeps the fields the index needs. The download
 * URL has to be the one of this tag, so a link can never move to a newer file.
 */
export function checkAsset(repository, tag, asset) {
  const label = `${repository} ${tag} asset ${JSON.stringify(asset.name)}`;
  const url = `https://github.com/${repository}/releases/download/${tag}/${asset.name}`;
  if (!/^[A-Za-z0-9._+-]+$/.test(asset.name) || asset.browser_download_url !== url) {
    throw new Error(`${label}: unexpected name or download URL`);
  }
  if (asset.state !== "uploaded" || !/^sha256:[0-9a-f]{64}$/.test(asset.digest)) {
    throw new Error(`${label}: no SHA-256 digest, or the upload has not finished`);
  }
  return { name: asset.name, url, sha256: asset.digest.slice("sha256:".length) };
}

/** Converts npm's sha512 integrity value to hexadecimal. */
export function integrityToHex(integrity) {
  if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
    throw new Error(`Unexpected npm integrity value ${JSON.stringify(integrity)}`);
  }
  return Buffer.from(integrity.slice("sha512-".length), "base64").toString("hex");
}

/**
 * Lists the CycloneDX files (.cdx.json) in an npm tarball. The tarball must match npm's
 * integrity value before anything reads it, and only the listed SBOMs are
 * extracted, into a new directory that is removed afterwards.
 */
export function sbomsInTarball(tarball, integrity) {
  if (createHash("sha512").update(tarball).digest("hex") !== integrityToHex(integrity)) {
    throw new Error("the tarball does not match npm's sha512 integrity");
  }
  const directory = mkdtempSync(join(tmpdir(), "sbom-index-"));
  try {
    const archive = join(directory, "package.tgz");
    writeFileSync(archive, tarball);
    const paths = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" })
      .split("\n")
      .filter((path) => path.endsWith(".cdx.json"))
      .sort();
    for (const path of paths) {
      if (!/^package(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)+$/.test(path)) {
        throw new Error(`unexpected path ${JSON.stringify(path)} in the tarball`);
      }
    }
    if (paths.length) {
      execFileSync("tar", ["-xzf", archive, "-C", directory, ...paths]);
    }
    // cdxgen ships templates with this ending that are not BOMs.
    return paths.flatMap((path) => {
      const content = readFileSync(join(directory, path));
      const sha256 = createHash("sha256").update(content).digest("hex");
      return JSON.parse(content).bomFormat === "CycloneDX" ? [{ path, sha256 }] : [];
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/**
 * Everything the generator reads from GitHub and npm. The tests replace the
 * two request functions.
 */
export function createSource(github = githubGet, npm = npmGet) {
  async function listAll(path) {
    const items = [];
    for (let page = 1; ; page++) {
      const answer = await github(`${path}?per_page=${PAGE_SIZE}&page=${page}`);
      if (!Array.isArray(answer)) {
        throw new Error(`GET ${path} did not return a list`);
      }
      items.push(...answer);
      if (answer.length < PAGE_SIZE) {
        return items;
      }
    }
  }

  return {
    async listTags(repository) {
      return (await listAll(`repos/${repository}/tags`)).map((tag) => tag.name);
    },

    /** The release of a tag with its assets, or undefined for none or a draft. */
    async getRelease(repository, tag) {
      const release = await github(`repos/${repository}/releases/tags/${tag}`);
      if (!release || release.draft) {
        return undefined;
      }
      const assets = await listAll(`repos/${repository}/releases/${release.id}/assets`);
      return {
        date: release.published_at,
        preRelease: release.prerelease,
        assets: assets.map((asset) => checkAsset(repository, tag, asset)),
      };
    },

    /** A published npm package and the SBOMs in it, or undefined. */
    async getPackage(name, version) {
      const answer = await npm(
        `https://registry.npmjs.org/${name.replace("/", "%2f")}/${version}`,
      );
      if (!answer) {
        return undefined;
      }
      const { tarball, integrity } = JSON.parse(answer).dist;
      const file = `${name.split("/")[1]}-${version}.tgz`;
      if (tarball !== `https://registry.npmjs.org/${name}/-/${file}`) {
        throw new Error(`${name}@${version}: unexpected tarball URL`);
      }
      const bytes = await npm(tarball);
      if (!bytes) {
        throw new Error(`GET ${tarball} failed: HTTP 404`);
      }
      try {
        return {
          package: name,
          tarballUrl: tarball,
          integrity,
          sboms: sbomsInTarball(bytes, integrity),
        };
      } catch (error) {
        throw new Error(`${name}@${version}: ${error.message}`);
      }
    },
  };
}
