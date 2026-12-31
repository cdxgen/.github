# Maintaining the SBOM index

`node sboms/update.mjs` reads the releases of the repositories in [config.json](config.json) and writes `index.json`, `cdxgen-org.cdx.json` and `README.md` in this directory. Do not edit those three files by hand. With `--check` it writes nothing and exits with 1 when a file is out of date. It needs Node.js, `tar` and an authenticated `gh`, and it only reads from GitHub and npm. Nothing is written when a request or a check fails.

SBOMs that are release assets are not downloaded, because GitHub reports the SHA-256 of each asset. The npm tarballs of a release are downloaded once, when the release is first indexed, and must match npm's sha512 integrity value before they are read.

## Configuration

Each repository has one or more release lines. A line with a `major` covers that major version, and a line without one covers every release. The first run indexes the newest final release of a line. Later runs add every newer release of the line and compare the indexed ones with what is published now. `packageSboms` maps the SBOM assets of the npm package to a name, `imageSboms` maps them to a container image, `binaries` lists the standalone commands, and `platformPackages` lists the endings of the npm packages that hold the native files.

Add a release line when a new major version is released, and a platform when a platform package is added. The run warns about a release above every configured line and about an asset that looks like an SBOM but matches no rule. It cannot notice a new platform package.

## index.json

`products`, `productReleases`, `components`, `componentReleases` and `collections` hold records with the field names and values of the [Transparency Exchange API](https://github.com/CycloneDX/transparency-exchange-api) 1.0.0 beta 2, so that an API could be generated from them. A UUID is random, is assigned once, and is found again by the name and version of its record. Do not rename a repository, command, image or SBOM in `config.json` without changing the name in `index.json` too, or it gets a new UUID. `createdDate` is when the index first held a record, and `releaseDate` is when the release was published.

When an SBOM under an existing tag is replaced, removed or added, the component release gets a new collection version with the reason, and the earlier version stays. The run also warns, because a published asset should not change. A release that is deleted stays in the index.

`npmPackages` and `unclassifiedAssets` are not part of that API. `npmPackages` lists the inspected npm packages, with the path and SHA-256 of each `.cdx.json` file inside. Those SBOMs are not TEA artifacts, because the URL of an artifact must return the SBOM itself and there is only a URL for the tarball. A release whose packages are not on npm yet is indexed by a later run.

## The workflows

[sbom-index.yml](../.github/workflows/sbom-index.yml) runs every Monday and keeps one pull request from the branch `automation/sbom-index`. It replaces that branch on every update, so do not commit to it. GitHub starts no workflows for a pull request opened with the workflow's own token, so the job runs the tests and `--check` before it pushes. Creating the pull request needs the setting "Allow GitHub Actions to create and approve pull requests", in the Actions settings of the organization and of this repository.

[sbom-index-tests.yml](../.github/workflows/sbom-index-tests.yml) runs the tests, which need no network:

```
node --test "sboms/test/*.test.mjs"
```
