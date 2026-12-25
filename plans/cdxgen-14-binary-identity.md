# Binary identity

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen-plugins-bin/issues/325 |
| Owner | To be assigned |
| AI use | Pair |
| Corpus | Part of [cdxgen-14-accuracy.md](cdxgen-14-accuracy.md) |

## Why

Some shipped code appears in no package database: a zlib linked into a vendor tool, an OpenSSL inside a Python wheel, a BusyBox in a router image, a library bundled into minified JavaScript. Studies of cdxgen, Syft and Trivy show all three miss most of it.

[RelicBOM](https://arxiv.org/html/2611.41599), a preprint, shows it can be done. It recovers 39.6% of the components in 1,173 ELF files with 78.7% precision, where the four other tools it tested find at most 0.3%. It has a language model propose names and a fixed step accept them. cdxgen needs a method that gives the same answer every time and works offline.

Two existing pieces help. blint-db holds symbols and function fingerprints from Meson, vcpkg, Conan and Homebrew builds. Its published images are 6 to 78 GB, so cdxgen needs something much smaller made from them. romi will already read the executables inside firmware.

## Scope

In scope: ELF, PE and Mach-O files in firmware, container images, wheels and plain directories, and libraries inside JavaScript bundles.

Out of scope: full disassembly and hardening checks, which stay with blint; deciding whether a component is vulnerable; and asking a language model or an online service.

## Approach

### Four tiers of evidence

| Tier | Evidence | Reported as |
| --- | --- | --- |
| 1. Stated | Go build information, `cargo-auditable` data, the ELF package note, an embedded SBOM, a file owned by a package | component with name, version and package URL |
| 2. Distinct marks | A version text that only one library writes, such as zlib's `deflate 1.3.1 Copyright`, supported by a second mark from the same library | component with version. A package URL only when the rule names one. |
| 3. Fingerprint | A set of constants, strings and function hashes that matches one library in the rule pack | component with a version range, or none, and no package URL |
| 4. Unknown | An executable that matches nothing | the file as a component, marked unidentified |

Every match records its technique, value, offset and confidence in CycloneDX `evidence.identity`. Tier 3 never supplies a package URL, because a scanner would treat a guess as a fact. When two libraries match the same evidence equally well, neither is reported and the file stays in tier 4 with the candidates listed.

Tier 4 matters as much as the others. It tells the reader that code is present and unnamed, where today nothing is said.

### The matcher

The matcher is a library crate in the romi workspace, `romi-ident`, with two ways in:

- `romi scan` calls it for executables found in firmware
- `romi identify <path>` runs it on files and directories, for images, wheels and `-t binary`

Placing it there lets one sandboxed process handle hostile binaries, with the limits and fuzzing romi already needs. Its results go in the `romi/1` report, in an `identities` list.

A second program is not needed, and cdxgen's BOM merging already accepts several sources of evidence. If blint is installed and `--deep` is on, its findings are merged as extra evidence for the same file.

### The rule pack

The pack is one file, built in the blint-db repository, versioned and signed, and shipped with the plugins. It holds:

- tier 2 rules: the patterns, the supporting marks, the package URL template and the CPE, each with at least one real binary that must match and one that must not
- tier 3 fingerprints: for each library, only the features that few other libraries share

Size is a hard limit, proposed at 25 MB compressed. A larger pack can be offered as a download that the operator names with `--identity-pack`. cdxgen does not fetch one by itself.

Read-only data survives stripping and changes little between compilers, so constants and strings carry most of the weight. Function hashes are a second signal and depend on the processor.

A rule enters the pack only after it runs against the whole blint-db corpus without matching a different project. Libraries that copy each other's code, such as forks of OpenSSL, are handled as a group: the match names the family when it cannot name the member.

### First libraries

The first pack covers what appears most in firmware and images: OpenSSL and its forks, mbedTLS, wolfSSL, zlib, zstd, xz, bzip2, curl, SQLite, libpng, libjpeg-turbo, libtiff, FreeType, expat, libxml2, PCRE, BusyBox, dnsmasq, Dropbear, musl, uClibc, FFmpeg, libwebp, lwIP and FreeRTOS. This includes the BusyBox, kernel, bootloader and libc work in cdxgen/cdxgen#4635 and cdxgen/cdxgen-plugins-bin#159, which should use this pack instead of their own rules.

### Wheels and other packages with native code

Libraries found inside a wheel become children of the Python package that ships them. Files placed in `<name>.libs` by the wheel repair tools keep the library's original name with a hash added, which is itself a tier 2 mark. This builds on cdxgen/cdxgen#4999.

### Bundled JavaScript

`lib/ecosystems/minjs.js` already reads library banners from minified files. Two sources are added:

- source maps, when present, list original paths such as `node_modules/lodash/map.js`. A version is reported only when the map or a banner states one.
- bundler comments and module names that keep the package path

This stays in JavaScript, because it is text and needs no helper.

## Measuring it

The corpus has two parts, kept separate:

- **Known**: libraries in the pack, compiled again with other compilers, versions and flags than blint-db used, stripped, and linked statically.
- **Held out**: libraries that are not in the pack. The right answer is tier 4, so any name given is an error.

Proposed thresholds for 14.0.0, to be confirmed after the first measurement: precision of at least 0.99 for tier 2 and 0.90 for tier 3. Recall is published without a threshold. RelicBOM's data set is run too, if its licence allows it.

## Deliverables

### D1. Rule pack format and builder (AppThreat/blint-db#44)

In blint-db, with the check against the whole corpus.

### D2. `romi-ident` with tiers 1, 2 and 4 (cdxgen/cdxgen-plugins-bin#329)

Depends on the romi foundation. This is the minimum for 14.0.0.

### D3. cdxgen mapping (cdxgen/cdxgen#5174)

Evidence, nesting, merging with blint and package databases, and no duplicates when a package already owns the file.

### D4. Tier 3 fingerprints (cdxgen/cdxgen-plugins-bin#330)

May move to 14.1 without holding the release.

### D5. Native code in wheels (cdxgen/cdxgen#5175)

### D6. Source maps and bundler names (cdxgen/cdxgen#5176)

### D7. Corpus and published results (cdxgen/cdxgen#5173)

## Risks and open questions

- **False names do harm.** A wrong component sends people after advisories that do not apply. Precision therefore decides what ships.
- **Backported fixes.** A distribution's zlib 1.2.11 may be patched. A version text identifies the upstream release and nothing more, and the evidence should say so.
- **Licences.** The pack is made from open-source builds. Copying short marks and hashes should be reviewed once, before the first release.
- **Two matchers.** blint keeps its own symbol matching. Both take their data from blint-db, so a library that one names and the other does not should be treated as a bug in the rule pack.

## Outcome

To be filled in when the work ends.
