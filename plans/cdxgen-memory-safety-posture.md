# Memory-safety posture facts in cdxgen

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen/issues/4986 |
| Owner | @prabhu |
| AI use | Auto |
| Corpus | none; each deliverable adds fixtures to cdxgen's tests |

## Why

dep-scan's memory-safety analyzer ([depscan-v7-memory-safety.md](https://github.com/owasp-dep-scan/.github/blob/main/plans/depscan-v7-memory-safety.md)) is gaining a per-component posture view: where memory-unsafe code is in a project and what protects it, shown as facts with evidence and never as a score. CISA's [Product Security Bad Practices](https://www.cisa.gov/resources-tools/resources/product-security-bad-practices) asks vendors for a memory-safety roadmap, and the joint report [Exploring Memory Safety in Critical Open Source Projects](https://www.cisa.gov/resources-tools/resources/exploring-memory-safety-critical-open-source-projects) (June 2024) measured exactly these facts: how much of each project is in a memory-unsafe language, and where.

On 2026-12-06 AI agents checked what cdxgen and the plugins provide for that view. Three gaps are in cdxgen: Python packages are not marked when they ship native extension modules or GPU device code (npm, Cargo, gems and ASAR archives already are), there is no language mix per component and no record of file kinds no analyzer reads (Zig, Fortran, assembly, CUDA), and there is no evidence of fuzzing. Swift unsafe-pointer use has no producer. The rusi rules that need the compiler backend do not say when they were skipped, which matters because dep-scan never runs Cargo build scripts on an untrusted project. Finally, the memory-safety work that is merged is not released: cdxgen 13.9.0 bundles atom 4.0.2, while master pins 4.0.5 and atom 4.0.6 is out, and the rusi, golem and kosi `*-MS-*` rules are on cdxgen-plugins-bin main as 4.5.0 with no release.

## Scope

Facts about native code, languages, unsafe boundaries and fuzzing per component, and the releases that carry the existing memory-safety work. Memory-safety rules stay with atom and chen ([atom memory-safety](https://github.com/AppThreat/atom)), the plugins ([plugins-memory-safety.md](plugins-memory-safety.md)) and blint.

## Deliverables

### D1. Release the memory-safety work

[cdxgen#4998](https://github.com/cdxgen/cdxgen/issues/4998). cdxgen 13.10.0 with atom 4.0.6 or later and cdxgen-plugins-bin 4.5.0, so `--reuse-atom`, `--memory-api-profiles`, the per-finding `function`, `purl` and `fingerprint`, the plugins' `*-MS-*` rules and [cdxgen#4777](https://github.com/cdxgen/cdxgen/issues/4777)'s properties reach dep-scan. Milestone 13.10.0.

### D2. Python packages with native extension modules or GPU device code

[cdxgen#4999](https://github.com/cdxgen/cdxgen/issues/4999). `cdx:pypi:native` and the native file kinds and counts, from `WHEEL` `Root-Is-Purelib`, platform tags, `RECORD` entries, sdist build backends and `nvidia-*` CUDA wheels. Milestone 14.0.0.

### D3. Language mix per component, and file kinds no analyzer reads

[cdxgen#5000](https://github.com/cdxgen/cdxgen/issues/5000). Files and lines per language for each component, with memory-unsafe languages named, and a list of file kinds no producer analyses. Milestone 14.0.0.

### D4. Fuzzing evidence per component

[cdxgen#5001](https://github.com/cdxgen/cdxgen/issues/5001). Fuzz harnesses in the tree and OSS-Fuzz or ClusterFuzzLite membership, as `cdx:fuzzing:*` properties. Milestone 14.0.0.

### D5. Swift unsafe-pointer inventory

[cdxgen#5002](https://github.com/cdxgen/cdxgen/issues/5002). Unsafe pointer and C interop uses per module, harvested where possible from Swift 6.2's opt-in strict memory safety diagnostics. Milestone 14.0.0.

### D6. rusi: say which memory-safety rules were skipped

[cdxgen-plugins-bin#281](https://github.com/cdxgen/cdxgen-plugins-bin/issues/281). The rules that need the compiler backend, listed as skipped with a reason on the stable arm. Milestone cdxgen-plugins-bin 4.5.0.

## Order of work

D1 first. D2 to D6 are independent.

## Risks and open questions

- **Language counts are not risk.** A large C share says where to look, not that the code is unsafe; dep-scan shows the facts beside findings and hardening, never a number built from them.
- **Fuzzing evidence is presence, not coverage.** A harness in the tree does not mean it runs or reaches much; the property says what was found and where.

## Outcome

Filled in when the work ends.
