import { integrityToHex } from "./sources.mjs";

const PLATFORMS = { linux: "Linux", darwin: "macOS", windows: "Windows" };
const BINARY =
  /^(.+)-(linux|darwin|windows)-(amd64|arm64)(-musl)?(-slim)?(-bun)?-postbuild\.cdx\.json$/;
const TAG = /^v(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

const collator = new Intl.Collator("en", { numeric: true });
const purl = (idValue) => ({ idType: "PURL", idValue });
const sha256 = (algValue) => [{ algType: "SHA-256", algValue }];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const majorOf = (version) => Number(version.split(".")[0]);
export const inLine = (line, version) =>
  line.major === undefined || line.major === majorOf(version);

/** Orders versions. A pre-release comes before its final release. */
export function compareVersions(a, b) {
  const [aCore, bCore] = [a.split("-")[0], b.split("-")[0]];
  return (
    collator.compare(aCore, bCore) ||
    Number(b !== bCore) - Number(a !== aCore) ||
    collator.compare(a, b)
  );
}

function npmPurl(name, version) {
  return `pkg:npm/${name.replace("@", "%40")}${version ? `@${version}` : ""}`;
}

/** Wide on purpose, so that an SBOM with a new name is noticed. */
export function looksLikeSbom(name) {
  return (
    /cdx|bom|spdx/i.test(name) &&
    /\.(json|xml|proto|pb|spdx|rdf|ya?ml)(\.gz|\.zip|\.zst)?$/i.test(name)
  );
}

/**
 * Splits the name of the SBOM of a standalone binary into the command and its
 * flavour, for example "Linux", true (musl) and "arm64 Bun".
 */
export function parseBinary(name) {
  const [match, command, platform, architecture, musl, slim, bun] =
    BINARY.exec(name) ?? [];
  if (!match) {
    return undefined;
  }
  const label = [architecture, slim && "slim", bun && "Bun"].filter(Boolean).join(" ");
  return { command, platform: PLATFORMS[platform], musl: Boolean(musl), label };
}

/** What an SBOM asset describes, or undefined when config.json has no rule. */
export function classify(repository, line, version, name) {
  if (Object.hasOwn(repository.packageSboms ?? {}, name)) {
    return {
      component: `${line.npmPackage} (npm package)`,
      artifact: repository.packageSboms[name],
    };
  }
  if (Object.hasOwn(repository.imageSboms ?? {}, name)) {
    const image = repository.imageSboms[name];
    return {
      component: `${image} (container image)`,
      identifiers: [
        purl(
          `pkg:oci/${image.split("/").at(-1)}?repository_url=${encodeURIComponent(image)}`,
        ),
      ],
      artifact: "Container image SBOM",
      distribution: `Container image ${image}, version ${version}`,
    };
  }
  const binary = parseBinary(name);
  if (binary && repository.binaries?.includes(binary.command)) {
    const flavour = `${binary.platform}${binary.musl ? " (musl)" : ""} ${binary.label}`;
    return {
      component: `${binary.command} (standalone binary)`,
      artifact: `SBOM of ${binary.command} for ${flavour}`,
      distribution: `${binary.command} for ${flavour}`,
      file: name.replace("-postbuild.cdx.json", ""),
    };
  }
  return undefined;
}

/** Groups the contents of a release by component. */
function describeRelease(repository, line, version, assets, packages) {
  const components = new Map([
    [
      `${line.npmPackage} (npm package)`,
      {
        identifiers: [purl(npmPurl(line.npmPackage))],
        releaseIdentifiers: [purl(npmPurl(line.npmPackage, version))],
        distributions: packages.map((entry) => ({
          description: `npm package ${entry.package}`,
          identifiers: [purl(npmPurl(entry.package, version))],
          url: entry.tarballUrl,
          checksums: [{ algType: "SHA-512", algValue: integrityToHex(entry.integrity) }],
        })),
        artifacts: new Map(),
      },
    ],
  ]);
  const unclassified = [];
  for (const asset of assets.filter(({ name }) => looksLikeSbom(name))) {
    const found = classify(repository, line, version, asset.name);
    if (!found) {
      unclassified.push(asset);
      continue;
    }
    const component = components.get(found.component) ?? {
      identifiers: found.identifiers ?? [],
      releaseIdentifiers: [],
      distributions: [],
      artifacts: new Map(),
    };
    components.set(found.component, component);
    if (found.distribution) {
      const file =
        found.file &&
        assets.find(({ name }) => name === found.file || name === `${found.file}.exe`);
      component.distributions.push({
        description: found.distribution,
        ...(file ? { url: file.url, checksums: sha256(file.sha256) } : {}),
      });
    }
    const artifact = component.artifacts.get(found.artifact) ?? {
      distribution: found.distribution,
      formats: [],
    };
    component.artifacts.set(found.artifact, artifact);
    const protobuf = asset.name.endsWith(".proto");
    artifact.formats.push({
      mediaType: protobuf
        ? "application/x.vnd.cyclonedx+protobuf"
        : "application/vnd.cyclonedx+json",
      description: `CycloneDX SBOM (${protobuf ? "protocol buffers" : "JSON"})`,
      url: asset.url,
      checksums: sha256(asset.sha256),
    });
  }
  return { components, unclassified };
}

export const emptyIndex = () => ({
  about:
    "SBOMs published with cdxgen releases, in records shaped like the objects of the Transparency Exchange API 1.0.0 beta 2. npmPackages and unclassifiedAssets are not part of that API. Generated by sboms/update.mjs, see MAINTAINING.md.",
  products: [],
  productReleases: [],
  components: [],
  componentReleases: [],
  collections: [],
  npmPackages: [],
  unclassifiedAssets: [],
});

/**
 * Returns a copy of the index with new releases added and indexed releases
 * compared with what is published now. A record is found again by its name and
 * version, so it keeps its UUID, and no record is ever removed.
 *
 * @param {Object} config Parsed config.json
 * @param {Object} previous The committed index.json, or emptyIndex()
 * @param {Object} source See createSource
 * @param {Object} context { now, uuid, warn }
 */
export async function updateIndex(config, previous, source, { now, uuid, warn }) {
  const index = structuredClone(previous);

  function upsert(list, matches, create) {
    let record = list.find((entry) =>
      Object.entries(matches).every(([key, value]) => entry[key] === value),
    );
    if (!record) {
      record = { uuid: uuid(), ...matches, ...create };
      list.push(record);
    }
    return record;
  }

  function addCollection(id, belongsTo, version, updateReason, artifacts) {
    index.collections.push({
      uuid: id,
      version,
      createdDate: now,
      belongsTo,
      updateReason,
      artifacts,
    });
  }

  /** Publishes a new collection version when the SBOMs of a release changed. */
  function updateCollection(release, wanted, label) {
    const versions = index.collections.filter(({ uuid: id }) => id === release.uuid);
    const latest = versions.at(-1);
    const before = new Map(latest?.artifacts.map((entry) => [entry.name, entry]));
    const removed = [...before.keys()].filter((name) => !wanted.has(name));
    const added = [];
    const updated = [];
    const artifacts = [...wanted].map(([name, { distribution, formats }]) => {
      const known = versions
        .flatMap((version) => version.artifacts)
        .findLast((entry) => entry.name === name);
      const changed = !known || !same(known.formats, formats);
      if (!before.has(name)) {
        added.push(name);
      } else if (changed) {
        updated.push(name);
      }
      if (!changed) {
        return known;
      }
      const target = release.distributions.find(
        ({ description }) => description === distribution,
      );
      return {
        uuid: known?.uuid ?? uuid(),
        version: (known?.version ?? 0) + 1,
        name,
        type: "BOM",
        createdDate: now,
        ...(target ? { distributionIds: [target.distributionId] } : {}),
        formats,
      };
    });
    if (!latest) {
      const reason = { type: "INITIAL_RELEASE" };
      addCollection(release.uuid, "COMPONENT_RELEASE", 1, reason, artifacts);
      return;
    }
    // TEA lists these in order of precedence for a mixed change.
    const changes = Object.entries({
      ARTIFACT_REMOVED: removed,
      ARTIFACT_ADDED: added,
      ARTIFACT_UPDATED: updated,
    }).filter(([, names]) => names.length);
    if (changes.length) {
      const comment = changes
        .map(([type, names]) => `${type}: ${names.join(", ")}`)
        .join("; ");
      warn(`${label}: the SBOMs of ${release.componentName} changed. ${comment}`);
      const reason = { type: changes[0][0], comment };
      addCollection(
        release.uuid,
        "COMPONENT_RELEASE",
        latest.version + 1,
        reason,
        artifacts,
      );
    }
  }

  function updateDistributions(release, wanted, label) {
    for (const fields of wanted) {
      const known = release.distributions.find(
        ({ description }) => description === fields.description,
      );
      if (!known) {
        release.distributions.push({ distributionId: uuid(), ...fields });
      } else if (fields.url && !same(known.checksums, fields.checksums)) {
        if (known.checksums) {
          warn(`${label}: the file of "${fields.description}" was replaced`);
        }
        Object.assign(known, fields);
      }
    }
  }

  async function applyRelease(name, repository, line, version, release) {
    const label = `${name} v${version}`;
    const here = (entry) => entry.repository === name && entry.version === version;
    let packages = index.npmPackages.filter(here);
    if (!packages.length) {
      const names = [
        line.npmPackage,
        ...(repository.platformPackages ?? []).map(
          (platform) => `${line.npmPackage}-${platform}`,
        ),
      ];
      for (const packageName of names) {
        const found = await source.getPackage(packageName, version);
        if (!found) {
          warn(`${label} is not indexed yet, because ${packageName} is not on npm`);
          return;
        }
        packages.push({ repository: name, version, ...found });
      }
      index.npmPackages.push(...packages);
    }

    const { components, unclassified } = describeRelease(
      repository,
      line,
      version,
      release.assets,
      packages,
    );
    index.unclassifiedAssets = [
      ...index.unclassifiedAssets.filter((entry) => !here(entry)),
      ...unclassified.map((asset) => ({ repository: name, version, ...asset })),
    ];
    for (const asset of unclassified) {
      warn(`${label}: no rule in config.json matches the SBOM ${asset.name}`);
    }

    const product = upsert(index.products, { name }, {});
    product.identifiers = repository.lines.map((entry) =>
      purl(npmPurl(entry.npmPackage)),
    );
    const dates = {
      createdDate: now,
      releaseDate: release.date,
      preRelease: release.preRelease,
    };
    const productRelease = upsert(
      index.productReleases,
      { product: product.uuid, version },
      {
        productName: name,
        ...dates,
        identifiers: [purl(npmPurl(line.npmPackage, version))],
        components: [],
      },
    );
    // TEA lets the flag be cleared later, but never set.
    productRelease.preRelease &&= release.preRelease;
    if (!index.collections.some((entry) => entry.uuid === productRelease.uuid)) {
      const reason = { type: "INITIAL_RELEASE" };
      addCollection(productRelease.uuid, "PRODUCT_RELEASE", 1, reason, []);
    }

    for (const [componentName, found] of components) {
      const component = upsert(index.components, { name: componentName }, {});
      component.identifiers = found.identifiers;
      const componentRelease = upsert(
        index.componentReleases,
        { component: component.uuid, version },
        {
          componentName,
          ...dates,
          identifiers: found.releaseIdentifiers,
          distributions: [],
        },
      );
      if (
        !productRelease.components.some((entry) => entry.release === componentRelease.uuid)
      ) {
        productRelease.components.push({
          uuid: component.uuid,
          release: componentRelease.uuid,
        });
      }
      updateDistributions(componentRelease, found.distributions, label);
    }
    for (const { release: id } of productRelease.components) {
      const componentRelease = index.componentReleases.find(({ uuid: u }) => u === id);
      componentRelease.preRelease &&= release.preRelease;
      const wanted = components.get(componentRelease.componentName)?.artifacts;
      updateCollection(componentRelease, wanted ?? new Map(), label);
    }
  }

  for (const [name, repository] of Object.entries(config)) {
    const published = (await source.listTags(name))
      .filter((tag) => TAG.test(tag))
      .map((tag) => tag.slice(1))
      .sort(compareVersions);
    const product = index.products.find((entry) => entry.name === name);
    const allIndexed = index.productReleases
      .filter((entry) => product && entry.product === product.uuid)
      .map((entry) => entry.version);
    for (const line of repository.lines) {
      const indexed = allIndexed.filter((version) => inLine(line, version));
      const candidates = published.filter((version) => inLine(line, version));
      if (!indexed.length) {
        // Start with the newest final release and leave older ones out.
        for (const version of candidates.reverse()) {
          const release = await source.getRelease(name, `v${version}`);
          if (release && !release.preRelease) {
            await applyRelease(name, repository, line, version, release);
            break;
          }
        }
        continue;
      }
      const oldest = indexed.sort(compareVersions)[0];
      const versions = new Set([
        ...indexed,
        ...candidates.filter((version) => compareVersions(version, oldest) > 0),
      ]);
      for (const version of [...versions].sort(compareVersions)) {
        const release = await source.getRelease(name, `v${version}`);
        if (release) {
          await applyRelease(name, repository, line, version, release);
        } else if (indexed.includes(version)) {
          warn(`${name} v${version} is no longer published. Its records are kept.`);
        }
      }
    }
    const newest = published.at(-1);
    if (newest && repository.lines.every((line) => line.major < majorOf(newest))) {
      warn(`${name} v${newest} belongs to no release line in config.json`);
    }
  }
  checkIndex(index);
  return index;
}

/** Throws when UUIDs repeat or a link is not bound to a version and checksum. */
export function checkIndex(index) {
  const distributions = index.componentReleases.flatMap((entry) => entry.distributions);
  // Collections share the UUID of their release, so they are left out here.
  const ids = [
    ...index.products,
    ...index.productReleases,
    ...index.components,
    ...index.componentReleases,
    ...distributions.map((entry) => ({ uuid: entry.distributionId })),
  ].map((entry) => entry.uuid);
  const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if (new Set(ids).size !== ids.length || !ids.every((id) => uuidV4.test(id))) {
    throw new Error("index.json has an invalid or repeated UUID");
  }
  const formats = index.collections.flatMap((collection) =>
    collection.artifacts.flatMap((artifact) => artifact.formats),
  );
  const links = [...formats, ...distributions.filter((entry) => entry.url)];
  for (const { url, checksums } of links) {
    const fixed =
      /^https:\/\/github\.com\/cdxgen\/[\w.-]+\/releases\/download\/v\d[^/]*\/[^/?#]+$/;
    const npm = /^https:\/\/registry\.npmjs\.org\/@[\w-]+\/[\w.-]+\/-\/[\w.-]+\.tgz$/;
    const digest = /^([0-9a-f]{64}|[0-9a-f]{128})$/;
    if (!(fixed.test(url) || npm.test(url)) || !digest.test(checksums?.[0]?.algValue)) {
      throw new Error(`index.json has an unexpected URL or checksum: ${url}`);
    }
  }
}
