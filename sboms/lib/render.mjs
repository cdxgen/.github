import { compareVersions, inLine, parseBinary } from "./index.mjs";

/** The newest release of each line, a final release before a pre-release. */
function newestReleases(config, index) {
  return Object.entries(config).flatMap(([name, repository]) =>
    repository.lines.flatMap((line) => {
      const releases = index.productReleases
        .filter((entry) => entry.productName === name && inLine(line, entry.version))
        .sort((a, b) => compareVersions(a.version, b.version));
      const newest = releases.findLast((entry) => !entry.preRelease) ?? releases.at(-1);
      if (!newest) {
        return [];
      }
      const { version } = newest;
      const here = (entry) => entry.repository === name && entry.version === version;
      const components = newest.components.map(({ release }) => ({
        ...index.componentReleases.find((entry) => entry.uuid === release),
        artifacts: index.collections.findLast((entry) => entry.uuid === release)
          .artifacts,
      }));
      return [
        {
          name,
          version,
          date: newest.releaseDate.slice(0, 10),
          components,
          packages: index.npmPackages.filter(here),
          unclassified: index.unclassifiedAssets.filter(here),
        },
      ];
    }),
  );
}

const hashes = (checksums) =>
  checksums.map(({ algType, algValue }) => ({ alg: algType, content: algValue }));

/**
 * Builds the CycloneDX index BOM. The serial number is kept, and the version
 * and timestamp change only when the rest of the content does.
 */
export function renderBom(config, index, previous, { now, uuid }) {
  const components = newestReleases(config, index).flatMap((release) =>
    release.components.flatMap((component) =>
      component.distributions.map((distribution) => {
        const artifacts = component.artifacts.filter(
          ({ distributionIds: ids }) =>
            !ids || ids.includes(distribution.distributionId),
        );
        const inside = release.packages
          .find((entry) => entry.tarballUrl === distribution.url)
          ?.sboms.map(({ path, sha256 }) => `${path} (SHA-256 ${sha256})`);
        const purl = distribution.identifiers?.[0].idValue;
        const externalReferences = artifacts.flatMap((artifact) =>
          artifact.formats.map((format) => ({
            type: "bom",
            url: format.url,
            comment: `${artifact.name}, ${format.mediaType}`,
            hashes: hashes(format.checksums),
          })),
        );
        if (distribution.url) {
          externalReferences.push({
            type: "distribution",
            url: distribution.url,
            ...(inside?.length
              ? { comment: `SBOMs inside this tarball: ${inside.join(", ")}` }
              : {}),
            hashes: hashes(distribution.checksums),
          });
        }
        return {
          type: component.componentName.endsWith("(container image)")
            ? "container"
            : "application",
          "bom-ref": `${release.name}@${release.version}#${distribution.description}`,
          name: purl
            ? distribution.description.replace("npm package ", "")
            : component.componentName.split(" (")[0],
          version: release.version,
          description: distribution.description,
          ...(purl ? { purl } : {}),
          externalReferences,
        };
      }),
    ),
  );
  const build = (serialNumber, version, timestamp) => ({
    bomFormat: "CycloneDX",
    specVersion: "1.7",
    serialNumber,
    version,
    metadata: {
      timestamp,
      component: {
        type: "application",
        "bom-ref": "cdxgen-org",
        name: "cdxgen-org",
        description: "Index of the newest cdxgen organization releases and their SBOMs",
      },
    },
    components,
  });
  if (!previous) {
    return build(`urn:uuid:${uuid()}`, 1, now);
  }
  const { serialNumber, version, metadata } = previous;
  const kept = build(serialNumber, version, metadata.timestamp);
  return JSON.stringify(kept) === JSON.stringify(previous)
    ? kept
    : build(serialNumber, version + 1, now);
}

export function escapeMarkdown(value) {
  return value
    .replace(/[\r\n]+/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replace(/[\\`*_[\]|~]/g, "\\$&");
}

// checkAsset and checkIndex leave no character in a URL that Markdown reads.
const link = (text, url) => `[${escapeMarkdown(text)}](${url})`;

function table(header, rows) {
  const lines = [header, header.map(() => "---"), ...rows];
  return lines.map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

function binaryRow(component) {
  const cells = { Linux: [], "Linux (musl)": [], macOS: [], Windows: [] };
  for (const { formats } of component.artifacts) {
    const { platform, musl, label } = parseBinary(formats[0].url.split("/").at(-1));
    cells[musl ? `${platform} (musl)` : platform].push({ label, url: formats[0].url });
  }
  return [
    escapeMarkdown(component.componentName.split(" (")[0]),
    ...Object.values(cells).map((links) =>
      links
        .sort((a, b) => (a.label < b.label ? -1 : 1))
        .map(({ label, url }) => link(label, url))
        .join(", "),
    ),
  ];
}

function renderRelease({ name, version, date, components, packages, unclassified }) {
  const parts = [
    `### ${link(`v${version}`, `https://github.com/${name}/releases/tag/v${version}`)} (${date})`,
  ];
  const withSboms = components.filter((component) => component.artifacts.length);
  const isBinary = (component) =>
    component.componentName.endsWith("(standalone binary)");
  const others = withSboms.filter((component) => !isBinary(component));
  if (others.length) {
    const rows = others.map((component) => [
      escapeMarkdown(component.componentName),
      component.artifacts
        .flatMap((artifact) =>
          artifact.formats.map(({ mediaType, url }) =>
            link(
              mediaType.endsWith("+json") ? artifact.name : `${artifact.name} (protobuf)`,
              url,
            ),
          ),
        )
        .join(", "),
    ]);
    parts.push(table(["Deliverable", "SBOM"], rows));
  }
  const binaries = withSboms.filter(isBinary);
  if (binaries.length) {
    parts.push(
      table(
        ["Standalone binary", "Linux", "Linux (musl)", "macOS", "Windows"],
        binaries.map(binaryRow),
      ),
    );
  }
  const paths = [
    ...new Set(packages.flatMap(({ sboms }) => sboms.map(({ path }) => path))),
  ].sort();
  if (paths.length) {
    const main = packages[0].package;
    const rows = paths.map((path) => [
      escapeMarkdown(path),
      packages
        .filter(({ sboms }) => sboms.some((sbom) => sbom.path === path))
        .map((entry) => link(entry.package.slice(main.length + 1) || main, entry.tarballUrl))
        .join(", "),
    ]);
    parts.push(
      `These SBOMs are inside the npm tarballs of the platform packages of ${main}, so they have no link of their own. Each link downloads a tarball, and the path says where the SBOM is in it.`,
      table(["Path in the tarball", "Tarballs"], rows),
    );
  }
  if (!withSboms.length && !paths.length) {
    parts.push(
      `No SBOM was found among the assets of this release or inside its npm packages: ${packages.map((entry) => escapeMarkdown(entry.package)).join(", ")}.`,
    );
  }
  if (unclassified.length) {
    parts.push(
      `These assets look like SBOMs, but the index does not know what they describe: ${unclassified.map((asset) => link(asset.name, asset.url)).join(", ")}.`,
    );
  }
  return parts;
}

/** Builds README.md, with the newest release of each line. */
export function renderReadme(config, index) {
  const releases = newestReleases(config, index);
  const sections = Object.entries(config).flatMap(([name, { description }]) => [
    `## ${link(name, `https://github.com/${name}`)}`,
    `${escapeMarkdown(description)}.`,
    ...releases.filter((release) => release.name === name).flatMap(renderRelease),
  ]);
  const example = releases
    .flatMap(({ components }) => components)
    .flatMap(({ artifacts }) => artifacts)
    .at(-1)?.formats[0].url;
  const intro = [
    "<!-- Generated by update.mjs. Do not edit this file, see MAINTAINING.md. -->",
    "# SBOMs of cdxgen releases",
    "This page links to the SBOMs of the newest release of each maintained line in the cdxgen organization. Each deliverable has its own SBOM, because a container image and a binary for one platform do not contain the same things. Every link names a fixed version. Releases without an SBOM are listed too, and say so.",
    "[index.json](index.json) holds the same links with their SHA-256 checksums, and keeps the releases indexed earlier. Its records are shaped like the objects of the [Transparency Exchange API](https://github.com/CycloneDX/transparency-exchange-api), but this is not such an API. [cdxgen-org.cdx.json](cdxgen-org.cdx.json) is a CycloneDX BOM that lists the deliverables below and refers to their SBOMs.",
    "In the tables of standalone binaries, Bun marks a binary that runs on Bun instead of Node.js, and slim marks one without the companion plugins.",
    "## Checking a download",
    "Run this in a clone of this repository. The last two commands must print the same SHA-256 checksum. A match shows that the file is the one that was indexed, not who made it.",
    `\`\`\`sh
url=${example}
curl -fsSLO "$url"
shasum -a 256 "$(basename "$url")"
jq -r --arg url "$url" '[.collections[].artifacts[].formats[] | select(.url == $url)] | last | .checksums[0].algValue' sboms/index.json
\`\`\``,
  ];
  return `${[...intro, ...sections].join("\n\n")}\n`;
}
