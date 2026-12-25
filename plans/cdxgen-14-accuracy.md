# Measured and honest accuracy

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen/issues/5160 |
| Owner | To be assigned |
| AI use | Pair |
| Corpus | `cdxgen-14-accuracy.corpus.json`, to be added with D3 |

## Why

A BOM that is missing half its components looks the same as a complete one. Published studies found this in cdxgen:

- [Preet018's comparison](https://github.com/Preet018/SBOM-Generators-Comparative-Study) of 13.2.0 found a Gradle project without a usable toolchain that gave an empty result silently, and recall that fell from 0.98 to 0.92 when Maven Central limited requests. Fixes for that batch were merged on 3 December 2026 and have not been measured again.
- [A study of more than 3,000 JavaScript and Rust projects](https://arxiv.org/pdf/2609.19920) traced part of the remaining gap in 12.0.0 to a fixed list of skipped directories such as `examples`. The list is still in `lib/inventory/analyzer.js:75`, with a second copy in `lib/inventory/atomUtils.js:53`.

cdxgen already has most of the machinery. The build ledger (`lib/core/buildLedger.js`) records missing tools, failed commands and fallbacks, and introspection grades each ecosystem. But both run only with `--introspect`. The composition that `postgen.js:1714` writes appears only when the BOM was filtered, and it always says `incomplete`.

## Scope

In scope: recording what a scan did not cover, on every run; a corpus with answer keys; a scorer; published results.

Out of scope: judging whether a gap matters, which is dep-scan's work, and changing how introspection scores a build.

## Approach

### Coverage records

A coverage record says that some input was not read, or was read in a weaker way. Recording is always on, unlike the ledger. The reasons are a closed set:

| Reason | Example |
| --- | --- |
| `excluded-default` | a directory skipped by a built-in list |
| `excluded-user` | `--exclude`, `--exclude-type`, a filter |
| `outside-root` | a link that leaves the project |
| `unsupported` | an ecosystem marker or file kind no parser reads |
| `tool-missing`, `tool-failed`, `tool-disabled` | Gradle absent, failing, or skipped because installs are off |
| `helper-missing` | romi or atom is not installed |
| `network-refused`, `rate-limited` | an allowlist or HTTP 429 |
| `limit-reached` | a size, depth, count or time limit |
| `parse-failed` | a file that could not be parsed |
| `sandbox-denied` | the sandbox refused a file, host or program |

Each record holds the reason, the ecosystem, what may be missing (the ledger's existing `impact` values), a count, and up to ten example paths relative to the project. Records are merged by reason, ecosystem and top-level directory, and capped, so a hostile project cannot grow the BOM with them. Paths pass through the existing redaction. A record never contains an internal package name or a trusted host.

Worker threads return their records with their results, because a worker has its own copy of module state.

### In the BOM

- `compositions` gets one entry per ecosystem root. The aggregate is `complete` only when that ecosystem reached the `resolved` or `lockfile` tier and has no record whose impact is `components` or `transitive-deps`. Otherwise it is `incomplete`. It is `unknown` when cdxgen cannot tell.
- `metadata.properties` gets `cdx:coverage:<reason>` with the count, so a consumer can read the summary without another file.
- `--coverage-report <path>` writes every record as JSON with a published schema, `cdxgen-coverage/1`.
- The terminal prints one line per ecosystem that is not complete.

`complete` is a strong claim. A static lockfile scan can be complete about the lockfile and still miss vendored code, so `docs/COVERAGE.md` has to define what each aggregate covers.

### Failing on gaps

`--fail-on-gap <reasons>` writes the BOM and the report, then ends with an exit status that nothing else uses. 0, 1, 4, 5 and 6 are taken by cdxgen, and `cdx-validate` uses 3. `--fail-on-error` and `--introspect-fail-below` keep their meaning.

### Default skip lists

The two copies of the list become one module. A directory that contains its own package manifest is no longer skipped because of its name. The remaining skips are recorded as `excluded-default`. `ASTGEN_IGNORE_DIRS` keeps working.

### Corpus

Answer keys must not come from cdxgen, or the corpus would only measure agreement with itself.

| Family | Answer key |
| --- | --- |
| npm, pnpm, Yarn | the package manager's own listing after a clean install |
| Maven, Gradle | the build tool's resolved dependency report |
| Python (uv, Poetry, pip) | `pip inspect` in a clean environment |
| Go, Rust, .NET, PHP, Ruby | `go list -m all`, `cargo metadata`, `dotnet list package`, `composer show`, `bundle list` |
| Container images (Debian, Alpine, a RHEL family image, distroless, multi-stage Go and Java) | the distribution's package database, plus the recorded build inputs |
| Binaries and bundles | the build recipe, as described in the binary identity plan |
| Firmware | the existing firmware corpus |

The first version aims for at least five pinned projects per family, chosen to include workspaces, version conflicts, vendored code and missing toolchains. Every project also runs in a degraded form (no toolchain, no network, installs off), where the check is that the gap is recorded, not that recall stays high. Inputs are pinned by commit or digest, use the existing `corpus-manifest.schema.json`, and are stored as an OCI artifact when they do not fit in git.

### Scoring

The scorer lives in `contrib/accuracy/` and reuses `contrib/sbom-normalize.js`. Components are compared by package URL without qualifiers. For each project it reports:

- component recall and precision, and the share of matches with the exact version
- dependency edge recall and precision, where the key has edges
- scope agreement
- the number of missing components that no coverage record explains

Results are given per project, per ecosystem as a mean, and pooled. The two averages can rank tools differently, as they did in the study above, so both are always shown.

A fast subset runs on pull requests from recorded inputs. The full corpus runs nightly and before a release. Thresholds only go up, and lowering one needs a written reason in the same change.

### Comparison with other tools

Each major and minor release runs pinned versions of Syft and Trivy on the public corpus and publishes the results in `docs/ACCURACY.md`, with commands, versions and raw output. Weak results are included. The Preet018 study is run again on 14.0.0 using its own published method.

## Deliverables

### D1. Coverage records (cdxgen/cdxgen#5163)

The recorder, its closed set of reasons, and producers at every existing fallback, skip and limit. Done when a test for each reason shows a record, and a test proves the cap.

### D2. Coverage in the BOM (cdxgen/cdxgen#5166)

Compositions, properties, the report file, `--fail-on-gap` and `docs/COVERAGE.md`. Done when BOMs validate at 1.6, 1.7 and 2.0, and golden files are regenerated in one separate commit.

### D3. Corpus and answer keys (cdxgen/cdxgen#5164)

The manifest, the build scripts for the keys, and the stored inputs.

### D4. Scorer and baseline (cdxgen/cdxgen#5165)

The scorer, plus results for the last 13.x release committed as the baseline. Everything that changes a parser or runtime waits for this.

### D5. One skip list (cdxgen/cdxgen#5167)

The merged list and the new rule for directories with a manifest. Done when the corpus shows the effect on recall and precision.

### D6. Published results (cdxgen/cdxgen#1645)

`docs/ACCURACY.md` with cdxgen, Syft and Trivy, and the repeated study.

## Risks and open questions

- **Precision may fall.** Reading `examples` finds packages the shipped product does not use. They need a scope or an occurrence path that lets a consumer drop them.
- **Answer keys can be wrong.** A resolver's output depends on platform and date, so keys are recorded once, in a pinned container, and reviewed when they are added.
- **How should `complete` be read by dep-scan?** Its planned composition checks depend on this, so the definition should be reviewed there before D2 merges.

## Outcome

To be filled in when the work ends.
