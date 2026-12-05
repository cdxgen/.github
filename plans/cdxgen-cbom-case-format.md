# One case format and ground truth for CBOM tests

| | |
| --- | --- |
| Epic | To be opened by a maintainer; proposed as a sub-issue of https://github.com/cdxgen/cdxgen/issues/4973 |
| Owner | @arrudacelso for the specification, the cases and the retests; a maintainer for D2 and D3 |
| AI use | Copilot |
| Corpus | [cdxgen-cbom-case-format.corpus.json](cdxgen-cbom-case-format.corpus.json) |

## Why

In cdxgen issue 4929 a maintainer hoped to make the CBOM complete by March 2027. "Complete" needs a test that says, file by file, what the CBOM must say and what it must not say, and a ground truth that does not come from the scanner. He also asked about the harness, the test infrastructure and the ground truth behind the AppSecLab reports, and whether a specification with an implementation plan could come out of it. This is that plan.

Two sets of tests already exist and do not share a format:

- **In cdxgen**, each report brought its own folder; twelve folders in `test/data` are named `cbom-*`. One of them already has one entry per file, as this plan asks: `test/data/cbom-rsa-grid`, added by a maintainer for issue 4929, has one entry per file for its 937 files, with what a CBOM must and must not say and, for each key, what OpenSSL, LibreSSL and pyca/cryptography (and ssh-keygen, for OpenSSH keys) read; `generate.mjs` writes the files again, with keys from a fixed seed, and `lib/cli/cryptoCertsRsaGrid.poku.js` reads the manifest. The others differ. `test/data/cbom-js-rsa` keeps its expectations in a table, checked against Node.js by `lib/inventory/cbomRsaOracle.poku.js`. `test/data/cbom-nonconformant` has a manifest that maps a name to a SHA-256. `test/data/cbom-pq-grid` has a manifest with the runtime result and the expected component for each of its 59 folders, and is a "reduced, representative subset" of a 600-file grid that lives outside the repository. `test/data/cbom-pq-mixed` has a manifest of its own, written by its `oracle.mjs`. Several formats and readers, and not every grid can be rebuilt from the repository.
- **In the AppSecLab labs** ([appseclab-io/notes](https://github.com/appseclab-io/notes), MIT), the grid labs (018, 020 and 021) each have a generator, a manifest and an oracle (lab 020 writes its manifest with the grid). [Lab 018](https://github.com/appseclab-io/notes/tree/main/001-099/018-rsa-written-2048-ways) writes eight RSA calls 2,048 ways and `oracle.mjs` runs every case before any scan. [Lab 021](https://github.com/appseclab-io/notes/tree/main/001-099/021-ml-kem-written-768-ways) does the same for ML-KEM, with ML-DSA cases around it, and `mutants.mjs` checks the oracle itself. [Lab 020](https://github.com/appseclab-io/notes/tree/main/001-099/020-weak-and-malformed-rsa-keys) writes 1,024 key and certificate files, each read by OpenSSL, LibreSSL, pyca/cryptography and Node.js before the scan. The manifests of these labs differ too.

The retest of issue 4929 on 3 December 2026 shows what a shared format buys ([comment](https://github.com/cdxgen/cdxgen/issues/4929#issuecomment-7399614186)): the whole grid ran against master and the new plugin, 1,024 of 1,024 files were listed, no value differed from the oracle, and the three gaps that remain came out, the first two each with its smallest file. Today that took a script written for that lab.

## Scope

A specification of one case format, a reader for it in cdxgen's tests, and the cases: the existing folders in cdxgen moved to the format, and the AppSecLab labs added to it, one area at a time.

Out of scope: changing what cdxgen writes. Every gap a case shows is reported in an issue, and its fix belongs there; the case stays and records it. Scoring and the corpus of the post-quantum plan (D15, issue 4971) are left to that plan; this one offers it its cases. Lab 016 (what a policy reads in a CBOM) is about consumers of a CBOM and stays out.

## Approach

**One entry per file.** Each case says what the file is, what it does when run (or, for a key or certificate, what its bytes hold), how the oracle proved that, and what a CBOM must say and must not say about it. The last two are lists of facts about the CBOM's components (name, OID, parameter set, size, property), in fields that each area's manifest describes, so a poku test can read the same case, and the golden runner could too.

**The ground truth is not the scanner.** For code, the oracle runs the case with keys made in memory and checks what it did (the padding, the digest, the key size, the parameter set read from the key's bytes). For keys and certificates, one library is not enough: several readers read each file and the key's numbers are checked directly. The manifest records which oracle and which version proved its cases. An oracle is itself tested: cases changed on purpose must fail it.

**Grids, not examples.** Cases come from a generator that writes every combination of a few axes (the call, the way to reach the function, the way to write the name; or the key, the byte form, the file kind). The generator, the oracle and the manifest are kept and named by digest, so the full grid can be made again. The full grid sits in `test/data` when it is small enough, as `cbom-rsa-grid` does; otherwise a subset with every value of each axis sits there and runs on every pull request, and the full grid runs where the maintainers choose.

**Controls.** Every grid has files that name the algorithm and do not use it, and files that are not code, so a case can say what the CBOM must not list.

**Known gaps stay as cases.** A case whose expected fact cdxgen does not write today is kept with a pointer to its issue, so the test shows the gap and turns green when the fix lands.

## Deliverables

### D1. The case format

A short specification in `docs/` and a JSON Schema, taken from the manifest of `cbom-rsa-grid` so that it stays valid as it is: the fields of a case (file, axes, what it is, the oracle and its readers, must, must not, open issue), the fields of a grid (axes and their values, generator, where the full grid is when only a subset is kept), and how a reader reports each case (right, wrong, open, fixed). Finished when the folders of D3 and the cases of D4 and D5 can be written in it without a field of their own. Owner: @arrudacelso, reviewed by a maintainer.

### D2. A reader in cdxgen's tests

A poku helper that takes a manifest in the D1 format, scans the cases, and fails on a case that is wrong (a fact missing, different or extra), and not on one that is open. Finished when it runs `cbom-rsa-grid` with the same result for every case as `cryptoCertsRsaGrid.poku.js` today. Owner: a maintainer, or @arrudacelso by pull request if preferred.

### D3. The existing folders in the format

`cbom-pq-grid`, `cbom-pq-mixed` and `cbom-nonconformant`, which have a manifest already, and then the other `cbom-*` folders get a D1 manifest, and the full grid behind `cbom-pq-grid` gets its generator into the repository or the corpus. Finished when each folder runs through D2. Owner: a maintainer, or @arrudacelso by pull request if preferred.

### D4. Certificates and keys, from lab 020

`cbom-rsa-grid` has a grid of the same shape as the lab's (16 keys, 8 byte forms, 8 file kinds), built for issue 4929 with its own keys, byte forms and files. D4 compares the two grids case by case, proposes the lab cases the folder does not cover, and adds, as open cases, the three gaps still open after issue 4929: a PEM `PUBLIC KEY` block that does not parse is listed with no mark; with the trustinspector plugin, certificates with RSA-PSS, Ed448 and SLH-DSA-SHA2-128s keys get `cdx:crypto:algorithm=0` (the plugin report recorded in `cbom-rsa-grid` gives `algorithm` `0` for the grid's 16 `pss-oid` certificates, and the grid's test does not check `cdx:crypto:algorithm`); the plugin and the JavaScript reader give the same certificate different properties, in fields the grid's test does not compare (such as `cdx:crypto:algorithm`, which only the plugin writes, and the signature algorithm). The smallest files of the first two, which also show the third, are in the corpus. Finished when the comparison is posted on the sub-issue and the open cases, with the lab cases the maintainers want, are in a pull request. Owner: @arrudacelso, by pull request to cdxgen.

### D5. JavaScript calls, from labs 018 and 021

RSA (8 calls x 16 ways to reach the function x 16 ways to write the name) and ML-KEM (3 levels x 16 x 16, with the ML-DSA, TLS group and certificate cases around it) as D1 grids, each with its runtime oracle and its controls, and a subset in `test/data`. Finished when both grids validate against the D1 schema and their subsets are in a pull request. Owner: @arrudacelso, by pull request to cdxgen.

### D6. Other labs, as candidates

Lab 017 (where RSA is used: 31 cases by role), lab 015 (what a CBOM says about keys: origin and lifetime) and lab 013 (Java) are candidates, not commitments: each comes in only if the maintainers find it useful, in the order they choose. D6 gets a sub-issue only when one of them is taken up. Owner: @arrudacelso, for any that is taken up.

### D7. A retest anyone can run

Each lab grid in D4 and D5 gets one command that runs it against a given cdxgen checkout and writes the result per case; today each lab's run.sh is tied to one commit. It needs Docker. We run it when a maintainer asks, for example before a release, and post the result where it was asked for. Finished when the command is in each lab and has run once against master. Owner: @arrudacelso.

## Risks and open questions

- **Where the format lives.** `docs/` in cdxgen, or a schema under `.github` shared with dep-scan's crypto corpus. For the maintainers.
- **Fit with the post-quantum plan.** D15 there (issue 4971) plans labelled fixtures and a scorer; this format could be its input, or it could absorb this plan. Either way we offer cases as input to D15, not ownership of any part of it. For the maintainers.
- **Runtime versions.** Oracles depend on the runtime: a Node.js that learns a new name changes what a case does. The manifest records the versions that proved its cases, and the retest notes when they change.
- **Size.** The full grids are a few thousand small files. They are rebuilt from the generators, so only the generators, oracles, manifests and fixed files need storage.
- **One-sided cases.** Cases that only say what must be listed miss false positives; every grid needs its controls before it is merged.

## Outcome

Filled in when the work ends.
