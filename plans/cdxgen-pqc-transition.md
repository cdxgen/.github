# Post-quantum transition with cdxgen

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen/issues/4973 |
| Owner | @prabhu |
| AI use | Auto |
| Corpus | [cdxgen-pqc-transition.corpus.json](cdxgen-pqc-transition.corpus.json), added by D15 |

## Why

On 2 December 2026 the NSA published [Immediate Actions to Push Toward Post-Quantum](https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF) (PP-26-4956). It asks owners and vendors to act now rather than plan: inventory where cryptography is used, move TLS to 1.3 with hybrid ML-KEM key establishment ([RFC 10024](https://www.rfc-editor.org/rfc/rfc10024), August 2026), stand up post-quantum certificate authorities, re-issue certificates and re-sign software and firmware, update software so the post-quantum options are used and the classical fallbacks are removed, and triage, isolate and monitor what cannot be upgraded. The same day, ONCD, NSA and CISA said that frontier AI companies had disclosed discoveries affecting some cryptography in use, and eight companies (Amazon, Anthropic, Apple, Cloudflare, Google, Microsoft, OpenAI and Oracle) urged organisations to move to the NIST standards as soon as possible.

The deadlines around it are now concrete. [NIST IR 8547](https://csrc.nist.gov/pubs/ir/8547/final) became final on 27 October 2026: every quantum-vulnerable public-key algorithm is deprecated after 2030 and disallowed after 2035, at every key size, so RSA-3072, P-256 and Ed25519 are on the list as well as RSA-2048. For US federal systems, [EO 14412](https://www.federalregister.gov/documents/2026/06/25/2026-12909/securing-the-nation-against-advanced-cryptographic-attacks) and OMB M-26-15 (24 June 2026) ask for post-quantum key establishment on high-value systems by the end of 2030, post-quantum signatures by the end of 2031, TLS 1.3 by 2 January 2030, and an automated inventory that feeds a central CBOM from SBOM analysis, code testing and network scanning; CISA's CBOM minimum elements are due around March 2027. National Security Systems buy only CNSA 2.0 products from 1 January 2027. The UK NCSC asks for discovery and a plan by 2028, and the EU roadmap for high-risk uses to move by the end of 2030.

Much of the migration is a version bump, which is good news for users and a job a BOM tool is well placed to do. OpenSSL 3.5 (April 2025), Go 1.24, rustls 0.23.27 with aws-lc-rs, Node.js 22.20 and 24.5, JDK 27 (and 25.0.5), NSS 3.118, Bouncy Castle 1.87, Envoy 1.40, Caddy 2.10, OpenSSH 10.0, iOS and macOS 26 all negotiate X25519MLKEM768 by default. A service on an older runtime, a pinned group list that leaves the hybrid group out, a base image with OpenSSL 3.0, or a reqwest build with the ring provider stays classical, and nobody notices because nothing fails. Key generation, signatures, certificates, code signing and stored data are the harder part, and there the user needs to know where each use is, what replaces it, how much code depends on it and what to do first.

cdxgen already produces a good CBOM. It finds algorithms in JavaScript and TypeScript, Go, Rust, Kotlin, Scala and .NET source, Java and Python through atom, certificates, keys and Kubernetes TLS secrets, TLS group settings in nginx, Apache, `openssl.cnf` and `java.security`, the default key exchange of seven TLS stacks with a cited source per version range (`data/tls-key-exchange-defaults.json`), root file system trust stores through trustinspector, and handshakes seen at run time through tracebom. Every producer names algorithms through one identity with OID, parameter set and NIST quantum security level, and `pqcMigration.js` assigns the IR 8547 classes. The gaps are in turning that inventory into a migration:

- The post-quantum class, its dates and the CNSA status are missing from the default CycloneDX 1.7 output ([#4950](https://github.com/cdxgen/cdxgen/issues/4950), [#4951](https://github.com/cdxgen/cdxgen/issues/4951)).
- Nothing says what to move to: the first version of a TLS stack that uses the hybrid group by default, or the algorithm and API that replace a quantum-vulnerable one ([#4958](https://github.com/cdxgen/cdxgen/issues/4958)).
- The 18 `cbom-security` rules are about weak cryptography today; no rule speaks about migration, deadlines, downgrade paths or pre-standard hybrids.
- Several producers lose detail or whole classes of use, verified with reproducers on 3 December 2026 ([#4952](https://github.com/cdxgen/cdxgen/issues/4952) to [#4957](https://github.com/cdxgen/cdxgen/issues/4957), [cdxgen-plugins-bin#259](https://github.com/cdxgen/cdxgen-plugins-bin/issues/259) to [#261](https://github.com/cdxgen/cdxgen-plugins-bin/issues/261), [AppThreat/atom#438](https://github.com/AppThreat/atom/issues/438), [AppThreat/chen#361](https://github.com/AppThreat/chen/issues/361)).
- Whole areas the advisory names are not read: TLS settings written in code, SSH, IPsec and VPN configuration, package and image signing keys, infrastructure code and cloud TLS policies, and the endpoints a service actually exposes.
- Evidence and reach exist for JavaScript and in parts for Go and .NET; elsewhere a component says an algorithm is used, not where and from which entry point.
- There is no view that answers the advisory's questions, and no measure of whether a project moved between two scans.

## Scope

cdxgen (the `cbom` command, `--include-crypto`, evinse, `cdx-audit` rule packs, `cdx-validate` benchmarks, `cdxi`, the data files and docs), the cdxgen-plugins-bin helpers that produce crypto facts (golem, rusi, kosi, trustinspector, tracebom's helpers), and the atom and chen work cdxgen depends on for Java, Python, C and C++, PHP and Ruby. Binaries and their signatures are planned in blint ([owasp-dep-scan/blint#345](https://github.com/owasp-dep-scan/blint/issues/345), D11 [blint#356](https://github.com/owasp-dep-scan/blint/issues/356)); firmware signing in the firmware plans ([cdxgen-plugins-bin#149](https://github.com/cdxgen/cdxgen-plugins-bin/issues/149), [#154](https://github.com/cdxgen/cdxgen-plugins-bin/issues/154)). How dep-scan turns these facts into findings, plans and progress is in [owasp-dep-scan/.github plans/depscan-v7-crypto.md](https://github.com/owasp-dep-scan/.github/blob/main/plans/depscan-v7-crypto.md).

Out of scope: changing anyone's code or configuration (the tools report and suggest; a person or an agent with consent applies), scanning networks the user did not name, a single readiness score, and certifying compliance.

## Approach

**Facts with a source, not opinions.** Every class, status, deadline, replacement and default version comes from a data file in cdxgen that cites the document or release note it was taken from, as `tls-key-exchange-defaults.json` and `pqc-migration.json` already do, and the BOM names the source next to the fact. A row that cannot be confirmed from a primary source is left out rather than guessed. The same files feed every producer, cdx-audit and dep-scan, so there is one place to correct a fact.

**Two kinds of finding.** Misuse (weak today: MD5, ECB, RSA-1024, TLS 1.0, verification off) stays in `cbom-security`. Migration (correct today, quantum-vulnerable or outside a chosen policy) goes into a new `cbom-pqc` category with its own rule ids, so users can gate on one without drowning in the other.

**Priority follows the guidance.** Key establishment first, because recorded traffic can be decrypted later; then signatures that are trusted for a long time (roots, CAs, code and firmware signing); then the rest. Within each, exposed before internal, long-lived data before short, and version bumps before code changes because they are cheap. The tools record the facts that decide this (function, exposure, validity, how a fix is made); the order itself is applied by cdx-audit severities and by dep-scan.

**One migration step per finding.** Every migration finding says what to do in the user's terms: "raise the go directive to 1.24", "base image ships OpenSSL 3.0.13; OpenSSL 3.5 or later negotiates X25519MLKEM768 by default", "this `ssl_ecdh_curve` list leaves the hybrid group out", "re-issue this certificate before 2030", "`generateKeyPairSync('rsa')` signs tokens; ML-DSA-65 is available as `ml-dsa-65` in Node.js 24.6 and later".

**Coverage is stated.** A language or area no producer reads is reported as not assessed, never as "no cryptography".

## Deliverables

Milestones: cdxgen 13.10.0 for bugs and small data changes, 14.0.0 for the rest; cdxgen-plugins-bin 4.5.0; atom and chen v5.0.0.

### D1. Post-quantum facts at CycloneDX 1.6 and 1.7

[#4950](https://github.com/cdxgen/cdxgen/issues/4950) (merged in [cdxgen#5019](https://github.com/cdxgen/cdxgen/pull/5019) for 13.10.0). The IR 8547 class, `deprecatedAfter`, `disallowedAfter` and source become component properties at 1.6 and 1.7, not only CycloneDX 2.0 risks. Milestone 13.10.0.

### D2. CNSA 2.0 and 1.0 status

[#4951](https://github.com/cdxgen/cdxgen/issues/4951) (merged in [cdxgen#5019](https://github.com/cdxgen/cdxgen/pull/5019) for 13.10.0), with [#4949](https://github.com/cdxgen/cdxgen/issues/4949) (LMS, HSS, XMSS) and [#4948](https://github.com/cdxgen/cdxgen/issues/4948) (registry families) still open. A cited data file and a `cdx:crypto:cnsa:status` property on every classified algorithm, curve and group. Milestone 13.10.0 for #4951, #4948 and #4949.

### D3. Migration targets

[#4958](https://github.com/cdxgen/cdxgen/issues/4958) (merged in [cdxgen#5019](https://github.com/cdxgen/cdxgen/pull/5019) for 13.10.0). The replacement algorithm by function, the API in the component's language and the first runtime version that has it, and for TLS stacks the first version (or setting) that uses the hybrid group by default. Milestone 13.10.0.

### D4. More TLS stacks and the system OpenSSL

[#4959](https://github.com/cdxgen/cdxgen/issues/4959) (merged in [cdxgen#5019](https://github.com/cdxgen/cdxgen/pull/5019) for 13.10.0). Extend `tls-key-exchange-defaults.json` with the stacks that now default to hybrid key exchange (Bouncy Castle JSSE, NSS, LibreSSL, Envoy, Caddy, HAProxy, Apple OS 26, Go 1.27.5; Conscrypt, Windows Schannel and wolfSSL have no rows yet) and resolve runtimes that use the operating system's library (Python, including unpackaged interpreters in `/usr/local/bin`, .NET on Linux, Ruby, PHP, nginx, Apache) to the OpenSSL or LibreSSL package found in the image or root file system. Milestone 13.10.0.

### D5. `cbom-pqc` rules and policy profiles in cdx-audit

[#4960](https://github.com/cdxgen/cdxgen/issues/4960), with the public-key family fix [#4961](https://github.com/cdxgen/cdxgen/issues/4961) and the CBS-001 fix [#4952](https://github.com/cdxgen/cdxgen/issues/4952) (all three merged in [cdxgen#5019](https://github.com/cdxgen/cdxgen/pull/5019) for 13.10.0). A migration rule pack (PQC-001 to PQC-010, opt-in through `--bom-audit-categories cbom-pqc` or `cdx-audit --categories cbom-pqc`) that reads the facts from D1 to D4 and D6 to D10 with rendered rule mitigations and policy profiles for IR 8547 and CNSA 2.0 (`--policy cnsa-2.0`). Milestone 13.10.0.

### D6. TLS, SSH and VPN settings in configuration and code

[#4953](https://github.com/cdxgen/cdxgen/issues/4953) for configuration files, [#4962](https://github.com/cdxgen/cdxgen/issues/4962) for TLS settings written in code (Node.js `tls` options, Java `SSLParameters`, Python `ssl.SSLContext`, C `SSL_CTX_*`), with [cdxgen-plugins-bin#260](https://github.com/cdxgen/cdxgen-plugins-bin/issues/260) (Go, merged in [cdxgen-plugins-bin#282](https://github.com/cdxgen/cdxgen-plugins-bin/pull/282) for 4.5.0; cdxgen mapping of the per-site TLS and GODEBUG properties tracked with #4955 to #4957) and [#261](https://github.com/cdxgen/cdxgen-plugins-bin/issues/261) (Rust). The chen tags it needs: [AppThreat/chen#362](https://github.com/AppThreat/chen/issues/362). Milestones 14.0.0, plugins 4.5.0, chen v5.0.0.

### D7. Every producer keeps what it finds

The language gaps found with reproducers: [#4921](https://github.com/cdxgen/cdxgen/issues/4921) (atom flows by text), [#4954](https://github.com/cdxgen/cdxgen/issues/4954) (Swift), [#4955](https://github.com/cdxgen/cdxgen/issues/4955) (kosi mapping, a validation failure), [#4956](https://github.com/cdxgen/cdxgen/issues/4956) (dosai findings), [#4957](https://github.com/cdxgen/cdxgen/issues/4957) (golem parameter sets), [cdxgen-plugins-bin#259](https://github.com/cdxgen/cdxgen-plugins-bin/issues/259) (kosi key generation and KEM), [AppThreat/atom#431](https://github.com/AppThreat/atom/issues/431) and [#438](https://github.com/AppThreat/atom/issues/438), [AppThreat/chen#361](https://github.com/AppThreat/chen/issues/361), and JWT and JOSE signing algorithms (recorded for JavaScript; the library-internal noise from `node_modules` is [#4963](https://github.com/cdxgen/cdxgen/issues/4963)). Milestones 13.10.0 for the bugs, 14.0.0 and v5.0.0 for the rest.

### D8. Signing keys and trust anchors in the software supply chain

[#4964](https://github.com/cdxgen/cdxgen/issues/4964) (keys and keystores that are missed today) and [#4965](https://github.com/cdxgen/cdxgen/issues/4965) (Sigstore, provenance and what each key signs). SSH host and user keys, package repository signing keys (apt, rpm, apk), Sigstore and cosign keys and bundles, Java keystores, and the link from each to what it signs, so the advisory's fourth action (re-sign) has a list. Binaries and firmware come from blint and romi. Milestone 14.0.0.

### D9. Infrastructure code and cloud TLS policies

[#4966](https://github.com/cdxgen/cdxgen/issues/4966). Terraform and OpenTofu (`tls_private_key`, KMS key specs, certificate key algorithms, load balancer and CDN TLS policies), Kubernetes ingress and service mesh TLS settings, Helm values, and WireGuard and OpenVPN configuration. Cloud policies get the same kind of cited defaults table as TLS stacks (for example the AWS `*-PQ-2025-09` policies). Milestone 14.0.0.

### D10. Observed key exchange: tracebom and an opt-in TLS and SSH probe

[cdxgen-plugins-bin#262](https://github.com/cdxgen/cdxgen-plugins-bin/issues/262). tracebom already records offered and negotiated groups. Add an opt-in probe (a trustinspector subcommand in cdxgen-plugins-bin) that connects to endpoints the user names, or that a SaaSBOM lists when the user agrees, offers the hybrid groups and records what the server selects and the certificate chain's algorithms, as the OMB inventory's "network scanning" leg. Never on by default, never a range scan. Milestone plugins 4.5.0 and cdxgen 14.0.0.

### D11. Evinse: where each use is and what reaches it

[#4967](https://github.com/cdxgen/cdxgen/issues/4967). Occurrences with file and line and, where an engine gives one, a callstack for every producer's crypto components; the join from a crypto use to the SaaSBOM endpoint that exposes it and to data-flow sources tagged as sensitive; and per-language parity with the JavaScript path. Milestone 14.0.0.

### D12. Crypto agility and migration effort

[#4968](https://github.com/cdxgen/cdxgen/issues/4968) (JavaScript agility merged in [cdxgen#5019](https://github.com/cdxgen/cdxgen/pull/5019) for 13.10.0; the `parameter` kind and the other producers remain open). Facts that tell a team how hard a change is: whether the algorithm is a literal, a constant, configuration or a parameter; how many call sites reach each algorithm and through which project wrapper; and whether the provider is pluggable (JCA provider, OpenSSL provider, rustls `CryptoProvider`). Milestone 14.0.0.

### D13. The migration view: `cdxi`, reports and diffs

[#4969](https://github.com/cdxgen/cdxgen/issues/4969). A `.pqc` view in `cdxi` and a `cdx-audit` Markdown and HTML report grouped by the advisory's six actions, with counts, not-assessed areas and the step for each item; and a CBOM comparison that tells a team what moved between two scans. Milestone 14.0.0.

### D14. CBOM completeness and minimum elements

[#4970](https://github.com/cdxgen/cdxgen/issues/4970). A `cdx-validate` benchmark for what a migration needs from each crypto component (OID, primitive, parameter set, function, location, provider, class), and the CISA CBOM minimum elements when they are published (due around March 2027). Milestone 14.0.0.

### D15. PQC corpus and scorer

[#4971](https://github.com/cdxgen/cdxgen/issues/4971). Labelled fixtures per language, configuration set, certificate set and container image, shared with dep-scan's crypto corpus, with precision and recall per producer and per rule in CI. Milestone 14.0.0.

### D16. Documentation and agent skills

[#4972](https://github.com/cdxgen/cdxgen/issues/4972). A "Post-quantum migration with cdxgen" guide that follows the six actions with commands and sample output, updated `docs/CUSTOM_PROPERTIES.md`, and a migration skill in the cdxgen agent plugins with evals. Milestone 14.0.0.

### D17. Channels: services linked to the TLS stack that protects them

[cdxgen#5003](https://github.com/cdxgen/cdxgen/issues/5003). A `cdx:service:transport` fact (`tls`, `mtls`, `cleartext`, `unknown`) on every inbound and outbound service, a reference to the TLS stack component that serves it, and the configuration that overrides the stack's default, so harvest-now-decrypt-later risk can be read per channel rather than per algorithm call. Added on 2026-12-06 for dep-scan's harvest-now-decrypt-later view ([depscan-v7-crypto.md](https://github.com/owasp-dep-scan/.github/blob/main/plans/depscan-v7-crypto.md) D13). Milestone 14.0.0.

### D18. Data classification on services

[cdxgen#5004](https://github.com/cdxgen/cdxgen/issues/5004), with [atom#445](https://github.com/AppThreat/atom/issues/445) running chen's PII tags on every front end. `services[].data[]` filled from atom's sensitive-data tags and the plugins' sources, so a channel can say what it carries. Milestone 14.0.0.

### D19. Transport settings of database, broker and RPC clients

[cdxgen#5005](https://github.com/cdxgen/cdxgen/issues/5005) for configuration files and connection strings, and [cdxgen-plugins-bin#279](https://github.com/cdxgen/cdxgen-plugins-bin/issues/279) for code in golem, kosi, dosai and rusi: Postgres `sslmode`, MySQL `ssl-mode`, MongoDB `tls`, Kafka `security.protocol`, `rediss://`, `amqps://`, and the gRPC insecure channel APIs. Milestone 14.0.0.

### D20. Forward secrecy and session ticket keys

[cdxgen#5006](https://github.com/cdxgen/cdxgen/issues/5006). `cdx:crypto:tls:forwardSecrecy` from the configured suites, a `cbom-security` rule for static RSA key exchange, and ticket key files recorded as related crypto material by location only. Milestone 14.0.0.

### D21. SSH key-exchange defaults

[cdxgen#5007](https://github.com/cdxgen/cdxgen/issues/5007). A cited table beside the TLS defaults for OpenSSH, Go `x/crypto/ssh`, paramiko, JSch, Apache MINA SSHD, libssh, Dropbear and russh, by version. Milestone 14.0.0.

### D22. The first library version that offers ML-KEM and ML-DSA

[cdxgen#5008](https://github.com/cdxgen/cdxgen/issues/5008). Per ecosystem, the package and first version with a post-quantum API (Go standard library, `x/crypto`, pyca/cryptography, `aws-lc-rs`, RustCrypto, Bouncy Castle, liboqs and its wrappers), and a `cdx:crypto:pqc:libraryReadyFrom` property on the components that use them. Extends D3. Milestone 14.0.0.

### D23. One effective key exchange

[cdxgen#5009](https://github.com/cdxgen/cdxgen/issues/5009). `cdx:crypto:tls:effectiveKeyExchange` and its source, resolved once from observed, configured and default facts, with a conflict between them reported. Milestone 14.0.0.

### D24. TLS stacks inside binaries

[cdxgen#5010](https://github.com/cdxgen/cdxgen/issues/5010). The TLS defaults table applied to OpenSSL, BoringSSL, AWS-LC, wolfSSL and Go toolchain components that blint identifies inside binaries ([blint#350](https://github.com/owasp-dep-scan/blint/issues/350)). Milestone 14.0.0.

### D25. Producer fixes and additions for golem, rusi and kosi

[cdxgen-plugins-bin#276](https://github.com/cdxgen/cdxgen-plugins-bin/issues/276) (SHA-1 OID and HMAC, ECDSA and ML-DSA OIDs; closed in golem by [cdxgen-plugins-bin#282](https://github.com/cdxgen/cdxgen-plugins-bin/pull/282) for 4.5.0, with cdxgen's unknown-OID name fallback still to land with #4955 to #4957), [cdxgen-plugins-bin#277](https://github.com/cdxgen/cdxgen-plugins-bin/issues/277) (enclosing function on crypto items; closed in golem by [cdxgen-plugins-bin#282](https://github.com/cdxgen/cdxgen-plugins-bin/pull/282) for 4.5.0, with the atom-tools golden in [atom-tools#113](https://github.com/AppThreat/atom-tools/issues/113)), [cdxgen-plugins-bin#278](https://github.com/cdxgen/cdxgen-plugins-bin/issues/278) (non-constant-time comparisons of MACs, hashes and signatures) and [cdxgen-plugins-bin#280](https://github.com/cdxgen/cdxgen-plugins-bin/issues/280) (JWE, KMS key wrapping, OpenPGP and age). Milestone cdxgen-plugins-bin 4.5.0 for #276 and #277, 4.6.0 or later for the rest.

## Order of work

```
13.10.0  D1, D3, D4, and the bugs #4952, #4955, #4956, #4957, #4961, #4963, #4964
wave 1   D2, D5, D6, D15 (corpus first, so every later change is measured)
wave 2   D7 rest, D8, D9, D11, D12
wave 3   D10, D13, D14, D16
wave 4   D17 to D25 (added 2026-12-06; the golem OID fix in D25 goes with the 13.10.0 bugs)
```

dep-scan 7.0.0 takes post-quantum readiness and crypto reachability, not the harvest-now-decrypt-later channel view (the maintainer's choice on 2026-12-06). D20 to D24 feed readiness and keep their milestone. D17, D18 and D19 feed only the channel view and are Horizon Later with no milestone. In D25, the golem OID fix ([cdxgen-plugins-bin#276](https://github.com/cdxgen/cdxgen-plugins-bin/issues/276)) and the enclosing function ([cdxgen-plugins-bin#277](https://github.com/cdxgen/cdxgen-plugins-bin/issues/277)) stay; the constant-time, client-transport and JWE items ([#278](https://github.com/cdxgen/cdxgen-plugins-bin/issues/278), [#279](https://github.com/cdxgen/cdxgen-plugins-bin/issues/279), [#280](https://github.com/cdxgen/cdxgen-plugins-bin/issues/280)) come later.

## Risks and open questions

- **Facts go stale.** Runtime defaults change every few months. Each data file carries `lastUpdated`, each row a source, and a scheduled check compares the rows with the latest release notes of each project; a stale table is a bug, not a feature request.
- **Advice that breaks interoperability.** The step for TLS is the hybrid group first, with ML-KEM-only and removal of classical groups as a later step once peers support it; rules that flag a classical fallback stay in the CNSA profile, not the default one.
- **Too many migration findings.** A typical Java service uses RSA and ECDHE in many places. The `cbom-pqc` pack groups by algorithm and function and has lower default severities than misuse; dep-scan decides what reaches the focus set.
- **Probing is network activity.** D10 is opt-in, takes only named endpoints, rate-limits and records what it sent. Secure mode refuses it.
- **Policy is the user's.** cdxgen reports IR 8547 and CNSA status side by side; which one applies is a profile the user chooses.
- **Some guidance is secondary.** The NSA advisory PDF and the CNSA 2.0 FAQ were not reachable from the automated research (HTTP 403); the plan cites them as published and the data files will cite them only after a person has read the primary text.

## Outcome

Filled in when the work ends.
