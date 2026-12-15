# Examples of good evidence

These reports came from people outside the maintainer team. Each one was fixed quickly because it showed the problem in a way a maintainer could check without reading code first. They are listed here, with their authors' work credited in the commits that used it, to show what the forms in this repository ask for and why.

## Labs

**[cdxgen#4929](https://github.com/cdxgen/cdxgen/issues/4929), by Celso Arruda: certificates the plugin cannot parse are left out without a word.**
The report names the exact image, plugin version, commit, flags and environment (network off, folder mounted read-only). Every failing file sits next to a control file that works. Each certificate is checked by `openssl verify` first, so the expected answer does not depend on cdxgen. It cites NIST SP 800-56B Rev. 2 to show that the unusual exponent is allowed by the standard, and a Go issue to show that the second case occurs in real traffic. The tables of expected and actual results made the scope clear at a glance: one refused certificate in a PKCS #12 truststore removed every certificate in the store.

**[test/data/cbom-rsa-grid](https://github.com/cdxgen/cdxgen/tree/master/test/data/cbom-rsa-grid), built for the same issue: a grid with several oracles.**
Sixteen RSA keys, chosen by their numbers, are each written eight ways and in eight kinds of file. `generate.mjs` writes all of them from a fixed seed, and the manifest records, for each file, what OpenSSL, LibreSSL and pyca/cryptography read from it, and what a CBOM must and must not contain. It is the reference for [case-manifest.schema.json](case-manifest.schema.json).

**[AppSecLab notes](https://github.com/appseclab-io/notes), lab 021: an oracle that is tested too.**
The lab writes ML-KEM calls in many forms and runs each one, reading the key it made in three independent ways before any scan. `mutants.mjs` then changes cases on purpose to check that the oracle notices. The lab lives in its authors' own repository, next to its published write-up, and was proposed to cdxgen by permalinks pinned to a commit.

## Gap analysis

**[cdxgen#4983](https://github.com/cdxgen/cdxgen/issues/4983), by Amon K. (thedaemon-wizard): certificate rules compared with NIST IR 8547 and RFC 10073.**
The report runs the audit rules over test certificate hierarchies, with the plugin and with the Node.js fallback, and compares the findings with the standards. It tests the boundary itself: certificates that expire on 2035-06-30 and 2035-12-31 are flagged and one that expires on 2035-01-01 is not, while the standard says "after 2035". The two main gaps each come with the exact change that would close them.

## Adversarial review

**[cdxgen#5041](https://github.com/cdxgen/cdxgen/issues/5041), by Amon K. (thedaemon-wizard): the BOM names a tool that did not run.**
Instead of testing what cdxgen finds, this report tests what cdxgen says about itself. With `TRUSTINSPECTOR_CMD` pointing at another build, `metadata.tools` still lists the bundled plugin's version and hash. The report gives both SHA-256 values, so the mismatch is plain.

**[A review of our own test](https://github.com/cdxgen/.github/pull/33#issuecomment-7428607176), by Celso Arruda.**
While comparing a lab with `cbom-rsa-grid`, the author noticed that the recorded plugin report gives `algorithm` `0` for the grid's sixteen certificates whose key carries the RSA-PSS identifier, and that the test never checks that property. Tests and fixtures are code too, and a passing test that checks the wrong thing is worth reporting.

## Performance

**[owasp-dep-scan/dosai#70](https://github.com/owasp-dep-scan/dosai/issues/70), by August Johansson (webdevred): one string per call-graph edge.**
The report points at the exact line, explains why every key is alive at once, and estimates the cost from measured averages: about 447 bytes per key over 4,115,233 edges. The decisive part is the proof that the proposed change is safe: five runs, stock and patched, produce output with the same SHA-256 over 10.6 GB, once the timestamp is excluded.

## Correctness against a specification

**[owasp-dep-scan/dep-scan#540](https://github.com/owasp-dep-scan/dep-scan/issues/540), by August Johansson (webdevred): VDR references point at another vulnerability.**
Expected behaviour is quoted from the CycloneDX definition of the field. The report shows that the order changes between runs by fixing `PYTHONHASHSEED` to two values, and traces the wrong reference to the upstream OSV record, so the fix could go to the right layer.

## What these have in common

- The versions, commit, flags and environment are exact.
- The expected answer comes from somewhere other than the tool: another reader, a standard, the tool's own inputs, or a hash of the output.
- There is a control or a boundary case next to each failure.
- The report says why the problem matters to someone who reads the output.
- A proposed change comes with proof that it changes only what it should.
