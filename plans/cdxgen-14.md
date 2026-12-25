# cdxgen 14.0.0

| | |
| --- | --- |
| Epic | None. The 14.0.0 milestone groups the epics of the plans below. |
| Owner | To be assigned |
| AI use | Pair |
| Corpus | [cdxgen-14-accuracy.md](cdxgen-14-accuracy.md) and the existing `cdxgen-firmware-corpus.md` |

## Why

cdxgen 14 should be able to open anything, including hostile firmware, and say plainly what it could not see. Four themes carry the release: firmware BOMs, a new engine built on Bun and Rust, measured and honest accuracy, and identification of binaries that no package database describes. Sandboxing supports all four.

## Decisions

These were settled by the maintainer.

1. The release carries firmware, the Bun and Rust engine, honest accuracy, and binary identity.
2. The sandbox is on by default in secure mode and opt-in in plain `cdxgen`.
3. The Rust helpers stay optional and gain more features.
4. Changes needed in safer-exec are handed to the safer-exec 2.0 work. They are listed in [cdxgen-14-safer-exec.md](cdxgen-14-safer-exec.md) and are not specified further here.
5. The npm library API keeps working on Node.js 24 and later through 14.x. Bun becomes the runtime of released binaries, one target at a time, because programs that import cdxgen do not choose their runtime for its sake.
6. Secure mode refuses to run when the sandbox cannot be enforced, unless the operator passes `--sandbox=off`. A secure mode that silently runs unprotected is worse than an error.
7. The binary matcher is written in Rust beside romi and uses rules distilled from blint-db, so firmware scans do not need Python. blint stays the tool for deep analysis.
8. 14.0.0 waits for romi. Fingerprint matching, tier 3 of the binary identity plan, may move to 14.1.

One rule follows from the third decision. A feature that has a JavaScript implementation today keeps it. A new feature may exist only in Rust, and when its helper is missing the BOM records a coverage gap.

## The plans

| Plan | Covers |
| --- | --- |
| [cdxgen-14-accuracy.md](cdxgen-14-accuracy.md) | Coverage records, corpus, scoring, published results |
| [cdxgen-14-engine.md](cdxgen-14-engine.md) | Bun targets, Rust helper features, the rule for optional helpers |
| [cdxgen-14-binary-identity.md](cdxgen-14-binary-identity.md) | Statically linked C, native code in wheels, stripped firmware binaries, bundled JavaScript |
| [cdxgen-14-sandbox.md](cdxgen-14-sandbox.md) | The cdxgen side of sandboxing |
| [cdxgen-14-firmware.md](cdxgen-14-firmware.md) | Changes to the nine existing firmware and romi plans, which otherwise stand |
| [cdxgen-14-safer-exec.md](cdxgen-14-safer-exec.md) | Hand-off to the safer-exec 2.0 work |

## Order of work

```mermaid
flowchart LR
  A1[Accuracy: coverage records] --> A2[Accuracy: baseline of 13.x]
  A2 --> E1[Engine: remaining Bun targets]
  A2 --> E2[Engine: layer reader in Rust]
  S0[safer-exec: P0 items] --> S1[Sandbox: launcher]
  S1 --> S2[Sandbox: secure mode default]
  E1 --> S3[Bun cdxgen-secure]
  S2 --> S3
  R1[romi foundation] --> R2[romi UEFI and Linux formats] --> F[Firmware BOMs]
  R1 --> B1[Matcher and rule format] --> B2[Identity in firmware and images]
  A1 --> F
  A2 --> B2
```

Four pieces can start at once because they do not touch the same code: coverage records in cdxgen, the romi foundation in cdxgen-plugins-bin, the rule format with blint-db, and the P0 items in safer-exec.

The baseline has to be recorded before any parser or runtime moves. Without it, nobody can tell whether a change lost components.

**What can ship before 14.0.0.** The corpus, the scorer, coverage records behind `--coverage-report`, `--sandbox` as an experimental option and new `-bun` targets are all additive, so they can go into 13.x releases. Changed defaults wait for 14.0.0.

## Breaking changes in 14.0.0

| Change | Who notices | What to do |
| --- | --- | --- |
| Every BOM carries `compositions` and `cdx:coverage:*` properties | Anyone comparing BOMs byte for byte | Regenerate the stored BOM once |
| `cdxgen-secure` runs sandboxed and refuses to run when it cannot | Users on hosts or containers without the needed kernel support | Allow what the message names, or pass `--sandbox=off` |
| Released binaries that pass the Bun gates use Bun | Users of `NODE_OPTIONS` or Ed448 keys with those binaries | Use the `-node` build |
| JavaScript import analysis reads directories it skipped before, such as `examples` | Projects whose `scope` values change | Use `--exclude` |

## Release gates

14.0.0 ships when all of these hold.

1. For every ecosystem in the corpus, recall and precision are no lower than the recorded 13.x baseline, or the release notes name the loss.
2. No corpus run ends with exit code 0, fewer components than its answer key, and no coverage gap that explains it. This is the "silent empty output" check.
3. The firmware corpus passes its answer-key thresholds, and every malformed fixture ends in a named diagnostic.
4. `cdxgen-secure` passes the hostile project suite on Linux, macOS and the default Docker configuration.
5. Every Bun target that is a default passes its parity gates on each platform it is published for.
6. `contrib/rs-disable-golden-test.js` still passes, so a run without the Rust helpers gives the same result for every feature that has a fallback.
7. Accuracy results are published with the release, including the ecosystems where another tool does better.

If romi is late, the release waits for it, because firmware is the headline. If binary identity is late, 14.0.0 ships with exact identities only (tiers 1 and 2 of that plan) and fingerprints follow in 14.1.

## Not in 14.0.0

- A rewrite of the JavaScript parsers in Rust. The library holds about 373,000 lines of non-test JavaScript, and much of its accuracy lives in edge cases.
- CycloneDX 2.0 as the default output. The specification was not released as of 25 December 2026.
- Comparing declared, built and shipped components, recording what components can do, and third-party analyzer modules. The coverage records and evidence below are designed so that these can be added later.

## Risks

- **Two moving engines.** Changing runtime, sandbox and parsers together makes failures hard to trace. Each change therefore lands on its own, against the same corpus.
- **romi has not been started.** Its milestone in cdxgen-plugins-bin holds 22 open issues, nearly all of them romi. It has the longest path to the release.
- **safer-exec dependency.** The Docker image cannot become sandboxed by default until requirement S1 is met.

## Outcome

To be filled in when the work ends.
