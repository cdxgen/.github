# The cdxgen 14 engine: Bun and optional Rust helpers

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen/issues/5161, which continues cdxgen/cdxgen#2066 |
| Owner | To be assigned |
| AI use | Pair |
| Corpus | [cdxgen-14-accuracy.md](cdxgen-14-accuracy.md) |

## Why

Two things push cdxgen away from Node.js as the only engine.

**Startup and memory.** In a spike on one macOS arm64 machine, a slim cdxgen compiled ahead of time with Bun started warm in 39 ms against 232 ms for the Node.js build, and a lockfile scan used 55 MiB against 201 MiB. Long analysis was not faster: 3.9 s against 3.8 s.

**Untrusted binary formats.** Firmware, compressed layers and executables are parsed most safely in Rust, in a separate process with limits.

Speed is not a reason to move existing parsers to Rust. `docs/DEPRECATIONS.md` records that a JavaScript pool matched `cdxrs fetch` and that atom takes 89 to 99.7% of evinse time.

## Scope

In scope: the remaining Bun targets, the rule for optional helpers, and new features in the helpers.

Out of scope: rewriting ecosystem parsers in Rust, removing the Node.js library API, and moving atom.

## Approach: Bun

### Where things stand

Eight targets have experimental `-bun` builds: `aibom`, `cdxgen-slim`, `cdx-audit`, `cdx-convert`, `cdx-sign`, `cdx-validate`, `cdx-verify` and `hbom-slim`. The other six need something more.

| Targets | Blocked by |
| --- | --- |
| `hbom`, `obom`, `tracebom` | shipping native helpers next to a Bun executable. `packagesRoot.js` already finds them through caxa. |
| `cdxgen`, `cbom`, `saasbom` | `atom-parsetools`, which are Node.js scripts (astgen, phpastgen, rbastgen, scalasem) |

There is no `cdxgen-secure` build under Bun, because secure mode there would have nothing in place of Node's permission model. The sandbox plan supplies that.

### Steps

1. **Close the known gaps.** `contrib/alt-runtime-tests.js` lists 12 test files held back under Bun. Most only start the Node.js CLI by name and can be made to use the current runtime. Two need real answers: asar extraction, and different output from `parsers-misc`.
2. **Worker threads.** `lib/core/parallel.js` turns them off under Bun, so analysis uses one thread. Turn them on if the output is identical and the time improves on a large repository. Otherwise keep them off and write down why.
3. **Targets with native helpers.** Build `hbom`, `obom` and `tracebom`.
4. **atom-parsetools.** Compile the four scripts into one Bun executable in the atom-parsetools repository, and let atom be pointed at it. If atom cannot be, keep Node.js in the package as a file that is extracted only when one of them runs.
5. **Full targets.** Build `cdxgen`, `cbom` and `saasbom`. Compare ahead-of-time and bytecode builds on a large repository before choosing, because in the spike bytecode was about 1.5 times faster and used twice the memory.
6. **`cdxgen-secure`.** Built once the sandbox launcher exists.

### When a Bun build becomes the default

A target changes over on its own when all of these pass on every platform it is published for:

- its BOMs equal those of the Node.js build on the golden projects and the accuracy corpus, apart from timestamps, serial numbers and the runtime's own entries
- it ignores a hostile `bunfig.toml`, `.env`, `package.json` and `tsconfig.json` in the working directory
- signatures verify in both directions for every algorithm Bun supports
- proxy, private certificate authority and private registry tests pass
- cold start, warm start and peak memory are no worse
- two releases have passed without a bug that only the Bun build has

The goal for 14.0.0 is the eight targets above by default, with the other six published as `-bun` builds. The Node.js build of every target stays available with a `-node` suffix through 14.x. Bun calls ahead-of-time compilation experimental, so each target must also build as bytecode by changing one setting.

The npm package keeps `"node": ">=24"` and continues to support Bun and Deno as it does now. The container images keep Node.js while anything in them needs it.

## Approach: Rust helpers

### The rule for optional helpers

| Kind of feature | Without the helper |
| --- | --- |
| Has a JavaScript version today | The JavaScript version runs and gives the same output. `rs-disable-golden-test.js` proves it. |
| New, only in Rust | The feature is skipped. The BOM records `helper-missing` with the feature's name. The exit code is unchanged. |

`docs/DEPRECATIONS.md` gains one paragraph: a Rust path may be preferred without a speed gain when it moves the parsing of untrusted binary data out of the main process and gives the same output. The JavaScript version stays.

Every helper follows the conventions of `docs/CDXRS_PROTOCOL.md`: a versioned report, limits given by cdxgen, diagnostics in place of guesses, and no BOM policy in the helper. cdxgen treats a helper's output as untrusted, and checks its size and schema before using it.

### New features, in order

| # | Feature | Helper | JavaScript version |
| --- | --- | --- | --- |
| 1 | Firmware images | romi | no, new |
| 2 | Binary identification | romi workspace, see [cdxgen-14-binary-identity.md](cdxgen-14-binary-identity.md) | no, new |
| 3 | Container layer reader: tar inside gzip, zstd, xz and bzip2, whiteouts, links, and which layer added each file | cdxrs | partly. `lib/managers/docker.js` reads file capabilities from tar and gzip layers, and leaves them out for the whole image when one layer uses zstd, xz or bzip2. Which layer added a component is new. |
| 4 | Archive reader for jar, wheel, apk and zip, including nested archives | cdxrs | yes, `lib/core/streamZip.js` and callers |
| 5 | File inventory: walk, hash and file type in one pass | cdxrs | yes. Built only if a measurement on a large image shows a gain. |

Lockfile parsers stay in JavaScript in 14.0.0. They read text, they change often, and the sandbox contains them.

For features 3 and 4, the comparison with JavaScript covers hostile input too: path traversal, links that leave the root, duplicate entries, false sizes and compression bombs. Where the two disagree, the stricter result is the correct one, and the other is fixed.

All Rust parsers use `#![forbid(unsafe_code)]` in our own crates, `cargo-deny`, and one fuzz target per format, as the romi plan requires.

## Deliverables

### D1. Bun test gaps closed, and a decision on worker threads (cdxgen/cdxgen#5168)

### D2. Bun builds of `hbom`, `obom` and `tracebom` (cdxgen/cdxgen#5169)

### D3. atom-parsetools as one executable (AppThreat/atom-parsetools#124)

Work in AppThreat/atom-parsetools, and possibly in atom.

### D4. Bun builds of `cdxgen`, `cbom` and `saasbom` (cdxgen/cdxgen#5170)

### D5. Bun as the default for the first eight targets, with `-node` builds kept (cdxgen/cdxgen#5171)

### D6. The rule for optional helpers (cdxgen/cdxgen#5172)

The text in `docs/DEPRECATIONS.md`, and a test that removes each helper and expects a `helper-missing` record.

### D7. Container layer reader (cdxgen/cdxgen-plugins-bin#326)

Done when components carry the layer that added them, file capabilities are reported for images with zstd layers, and output for gzip layers equals the JavaScript version's on the image corpus.

### D8. Archive reader (cdxgen/cdxgen-plugins-bin#327)

### D9. File inventory, or a published measurement that says it is not worth building (cdxgen/cdxgen-plugins-bin#328)

## Risks and open questions

- **Spike numbers come from one machine.** Linux and Windows figures should be recorded from CI before any claim about speed is published.
- **Bun regressions.** The version is pinned, and a Bun security release triggers a rebuild, as for Node.js.
- **Ed448.** Bun's cryptography library does not have it. `cdx-sign` and `cdx-verify` have to name the `-node` build when they meet such a key.
- **Twice the release assets.** Six Node.js builds could be dropped in 15.0.0 if downloads show nobody needs them.
- **Platform gaps.** ppc64, riscv64 and 32-bit Arm have helpers but may have no Bun build. They keep Node.js.

## Outcome

To be filled in when the work ends.
