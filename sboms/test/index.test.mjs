import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { checkIndex, classify, compareVersions, looksLikeSbom } from "../lib/index.mjs";
import { escapeMarkdown, renderBom, renderReadme } from "../lib/render.mjs";
import { checkAsset, createSource, sbomsInTarball } from "../lib/sources.mjs";
import { update } from "../update.mjs";

const sboms = new URL("../", import.meta.url);
const committed = (name) => readFileSync(new URL(name, sboms), "utf8");
const realConfig = JSON.parse(committed("config.json"));
const cdxgen = realConfig["cdxgen/cdxgen"];

const root = mkdtempSync(join(tmpdir(), "sbom-index-test-"));
after(() => rmSync(root, { recursive: true, force: true }));

const sha = (text) => createHash("sha256").update(text).digest("hex");
const config = {
  "cdxgen/demo": {
    description: "Demo | repository",
    lines: [{ major: 2, npmPackage: "@cdxgen/demo" }],
    packageSboms: { "source.cdx.json": "Source SBOM" },
    binaries: ["tool"],
  },
};

function asset(name, content = name, tag = "v2.0.0") {
  return {
    name,
    state: "uploaded",
    digest: `sha256:${sha(content)}`,
    browser_download_url: `https://github.com/cdxgen/demo/releases/download/${tag}/${name}`,
  };
}

/** An npm tarball that holds the given files below package/. */
function tarball(files) {
  const directory = mkdtempSync(join(root, "tarball-"));
  mkdirSync(join(directory, "package"));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(directory, "package", name), content);
  }
  const archive = join(directory, "demo.tgz");
  execFileSync("tar", ["-czf", archive, "-C", directory, "package"]);
  const bytes = readFileSync(archive);
  const digest = createHash("sha512").update(bytes).digest("base64");
  return { bytes, integrity: `sha512-${digest}` };
}

const packed = tarball({
  "sbom.cdx.json": '{"bomFormat":"CycloneDX"}',
  "template.cdx.json": '{"metadata":{}}',
  "index.js": "",
});

/** A demo repository whose releases each test can change. */
function setup() {
  const directory = mkdtempSync(join(root, "run-"));
  const releases = {
    "v2.0.0": [
      asset("source.cdx.json"),
      asset("tool-linux-amd64"),
      asset("tool-linux-amd64-postbuild.cdx.json"),
    ],
  };
  const options = { draft: false, prerelease: false };
  const github = async (path) => {
    const url = new URL(path, "https://api.github.com");
    const page = (items) => {
      const start = (url.searchParams.get("page") - 1) * 100;
      return items.slice(start, start + 100);
    };
    const parts = url.pathname.split("/");
    if (parts[4] === "tags") {
      return page([{ name: "not-a-version" }, ...Object.keys(releases).map((name) => ({ name }))]);
    }
    if (parts[5] === "tags") {
      const published = releases[parts[6]];
      return published && { id: parts[6], published_at: "2026-01-02T03:04:05Z", ...options };
    }
    return page(releases[parts[5]]);
  };
  const npm = async (url) => {
    if (url.endsWith(".tgz")) {
      return packed.bytes;
    }
    const version = url.split("/").at(-1);
    return JSON.stringify({
      dist: {
        tarball: `https://registry.npmjs.org/@cdxgen/demo/-/demo-${version}.tgz`,
        integrity: packed.integrity,
      },
    });
  };
  const warnings = [];
  let minute = 10;
  const run = (extra = {}) =>
    update({
      directory,
      config,
      source: createSource(github, npm),
      now: `2026-01-03T00:${minute++}:00Z`,
      uuid: randomUUID,
      warn: (message) => warnings.push(message),
      ...extra,
    });
  const files = () =>
    readdirSync(directory).map((name) => [
      name,
      readFileSync(join(directory, name), "utf8"),
    ]);
  const index = () => JSON.parse(readFileSync(join(directory, "index.json"), "utf8"));
  /** All collection versions of the component with this name. */
  const collections = (name) => {
    const { componentReleases, collections: all } = index();
    const release = componentReleases.find((entry) => entry.componentName === name);
    return all.filter((entry) => entry.uuid === release.uuid);
  };
  return { directory, releases, options, warnings, run, files, index, collections };
}

const TOOL = "tool (standalone binary)";
const TOOL_SBOM = "tool-linux-amd64-postbuild.cdx.json";

describe("classify", () => {
  const find = (name) => classify(cdxgen, cdxgen.lines[0], "13.0.0", name);

  it("knows every published kind of asset name", () => {
    const expected = {
      "cdxgen-source.cdx.json": "@cdxgen/cdxgen (npm package)",
      "sbom-build.cdx.json": "@cdxgen/cdxgen (npm package)",
      "sbom-build.cdx.proto": "@cdxgen/cdxgen (npm package)",
      "cdxgen-oci-image.cdx.json": "ghcr.io/cdxgen/cdxgen (container image)",
      "cdxgen-secure-oci-image.cdx.json": "ghcr.io/cdxgen/cdxgen-secure (container image)",
      "cdxgen-deno-oci-image.cdx.json": "ghcr.io/cdxgen/cdxgen-deno (container image)",
      "cdxgen-bun-oci-image.cdx.json": "ghcr.io/cdxgen/cdxgen-bun (container image)",
    };
    for (const command of cdxgen.binaries) {
      for (const platform of ["darwin", "linux", "windows"]) {
        for (const variant of ["", "-slim", "-bun", "-slim-bun", "-musl", "-musl-slim-bun"]) {
          const name = `${command}-${platform}-arm64${variant}-postbuild.cdx.json`;
          expected[name] = `${command} (standalone binary)`;
        }
      }
    }
    for (const [name, component] of Object.entries(expected)) {
      assert.ok(looksLikeSbom(name), name);
      assert.equal(find(name)?.component, component, name);
    }
    assert.equal(
      find("cdx-audit-linux-amd64-musl-slim-bun-postbuild.cdx.json").distribution,
      "cdx-audit for Linux (musl) amd64 slim Bun",
    );
  });

  it("does not guess about other names", () => {
    for (const name of [
      "newtool-linux-amd64-postbuild.cdx.json",
      "cdxgen-linux-riscv64-postbuild.cdx.json",
      "constructor",
      "sbom.spdx.json",
    ]) {
      assert.equal(find(name), undefined, name);
    }
    assert.equal(looksLikeSbom("aibom-linux-amd64"), false);
    assert.equal(looksLikeSbom("aibom-linux-amd64.sha256"), false);
  });

  it("orders versions, with a pre-release before its final release", () => {
    const versions = ["13.10.0", "13.9.1", "13.10.0-rc.2", "13.10.0-rc.10"];
    assert.deepEqual(versions.sort(compareVersions), [
      "13.9.1",
      "13.10.0-rc.2",
      "13.10.0-rc.10",
      "13.10.0",
    ]);
  });
});

describe("sources", () => {
  it("rejects a URL of another release and a malformed digest", () => {
    const good = asset("a.cdx.json");
    const url = "https://github.com/cdxgen/demo/releases/latest/download/a.cdx.json";
    for (const bad of [
      { browser_download_url: url },
      { digest: null },
      { digest: "sha256:ABC" },
      { name: "a b.json" },
      { state: "starter" },
    ]) {
      assert.throws(() => checkAsset("cdxgen/demo", "v2.0.0", { ...good, ...bad }));
    }
    assert.equal(checkAsset("cdxgen/demo", "v2.0.0", good).sha256, sha("a.cdx.json"));
  });

  it("finds SBOMs in a tarball only after its integrity was verified", () => {
    assert.deepEqual(sbomsInTarball(packed.bytes, packed.integrity), [
      { path: "package/sbom.cdx.json", sha256: sha('{"bomFormat":"CycloneDX"}') },
    ]);
    const other = tarball({ "index.js": "other" });
    assert.throws(() => sbomsInTarball(other.bytes, packed.integrity), /integrity/);
    assert.throws(() => sbomsInTarball(packed.bytes, "sha1-abc"), /integrity/);
  });
});

describe("update", () => {
  it("writes the same bytes again when nothing is new", async () => {
    const demo = setup();
    assert.equal((await demo.run({ check: true })).length, 3);
    assert.deepEqual(demo.files(), []);
    assert.equal((await demo.run()).length, 3);
    const before = demo.files();
    assert.deepEqual(await demo.run(), []);
    assert.deepEqual(await demo.run({ check: true }), []);
    assert.deepEqual(demo.files(), before);
    assert.deepEqual(demo.warnings, []);
  });

  it("reads every page of assets", async () => {
    const demo = setup();
    for (let i = 0; i < 230; i++) {
      demo.releases["v2.0.0"].unshift(asset(`file-${i}`));
    }
    await demo.run();
    assert.equal(demo.collections(TOOL)[0].artifacts.length, 1);
  });

  it("adds newer releases, keeps older ones and keeps UUIDs", async () => {
    const demo = setup();
    demo.releases["v1.9.0"] = [];
    await demo.run();
    const before = demo.index();
    demo.releases["v2.1.0"] = [
      asset("source.cdx.json", "new", "v2.1.0"),
      asset(TOOL_SBOM, "new", "v2.1.0"),
    ];
    await demo.run();
    const { products, components, productReleases, componentReleases } = demo.index();
    assert.deepEqual(products, before.products);
    assert.deepEqual(components, before.components);
    assert.deepEqual(productReleases[0], before.productReleases[0]);
    assert.deepEqual(
      productReleases.map((entry) => entry.version),
      ["2.0.0", "2.1.0"],
    );
    assert.equal(new Set(componentReleases.map((entry) => entry.uuid)).size, 4);

    delete demo.releases["v2.0.0"];
    assert.deepEqual(await demo.run(), []);
    assert.match(demo.warnings.at(-1), /v2\.0\.0 is no longer published/);
  });

  it("publishes a new revision when a digest changes under the same tag", async () => {
    const demo = setup();
    await demo.run();
    const [first] = demo.collections(TOOL);
    demo.releases["v2.0.0"][2] = asset(TOOL_SBOM, "changed");
    await demo.run();
    const [kept, next, ...rest] = demo.collections(TOOL);
    assert.deepEqual(kept, first);
    assert.equal(rest.length, 0);
    assert.equal(next.version, 2);
    assert.equal(next.updateReason.type, "ARTIFACT_UPDATED");
    assert.equal(next.artifacts[0].uuid, first.artifacts[0].uuid);
    assert.equal(next.artifacts[0].version, 2);
    assert.equal(next.artifacts[0].formats[0].checksums[0].algValue, sha("changed"));
    assert.equal(demo.warnings.length, 1);
    const bom = JSON.parse(demo.files().find(([name]) => name.startsWith("cdxgen-org"))[1]);
    assert.equal(bom.version, 2);
  });

  it("records a removed asset, and its return as the same revision", async () => {
    const demo = setup();
    await demo.run();
    const [removed] = demo.releases["v2.0.0"].splice(2, 1);
    await demo.run();
    assert.equal(demo.collections(TOOL)[1].updateReason.type, "ARTIFACT_REMOVED");
    assert.deepEqual(demo.collections(TOOL)[1].artifacts, []);
    demo.releases["v2.0.0"].push(removed);
    await demo.run();
    const [first, , third] = demo.collections(TOOL);
    assert.equal(third.updateReason.type, "ARTIFACT_ADDED");
    assert.deepEqual(third.artifacts, first.artifacts);
  });

  it("lists and reports an SBOM without a rule", async () => {
    const demo = setup();
    demo.releases["v2.0.0"].push(asset("mystery_tool.cdx.json"));
    await demo.run();
    assert.equal(demo.index().unclassifiedAssets[0].name, "mystery_tool.cdx.json");
    assert.match(demo.warnings[0], /mystery_tool/);
    assert.match(readFileSync(join(demo.directory, "README.md"), "utf8"), /mystery\\_tool/);
  });

  it("skips drafts and flags a pre-release", async () => {
    const demo = setup();
    await demo.run();
    demo.releases["v2.1.0-rc.1"] = [];
    demo.options.draft = true;
    assert.deepEqual(await demo.run(), []);
    demo.options.draft = false;
    demo.options.prerelease = true;
    await demo.run();
    assert.deepEqual(
      demo.index().productReleases.map((entry) => entry.preRelease),
      [false, true],
    );
    assert.doesNotMatch(readFileSync(join(demo.directory, "README.md"), "utf8"), /rc\.1/);
  });

  it("leaves the files alone when anything fails", async () => {
    const demo = setup();
    await demo.run();
    const before = demo.files();
    demo.releases["v2.1.0"] = [asset(TOOL_SBOM, "x", "v2.1.0")];
    demo.releases["v2.2.0"] = [{ ...asset(TOOL_SBOM, "x", "v2.2.0"), digest: null }];
    await assert.rejects(demo.run(), /no SHA-256 digest/);
    assert.deepEqual(demo.files(), before);
  });
});

describe("generated files", () => {
  it("escapes Markdown", async () => {
    assert.equal(escapeMarkdown("a|b [c](d) <i>\n`x`"), "a\\|b \\[c\\](d) &lt;i> \\`x\\`");
    const demo = setup();
    await demo.run();
    assert.match(readFileSync(join(demo.directory, "README.md"), "utf8"), /Demo \\\| repo/);
  });

  it("match the committed index and configuration", () => {
    const index = JSON.parse(committed("index.json"));
    const bom = JSON.parse(committed("cdxgen-org.cdx.json"));
    checkIndex(index);
    assert.equal(renderReadme(realConfig, index), committed("README.md"));
    assert.deepEqual(renderBom(realConfig, index, bom, {}), bom);
  });
});
