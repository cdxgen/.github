# Labs

A lab is a test that anyone can run again: it generates its inputs, runs the tool with an exact command, and says what the output must and must not contain, and how that answer was proved without the tool under test. A good lab is the fastest way to get a problem fixed, because a maintainer, or an agent working for one, can confirm it in minutes and turn it into a regression test.

This page describes what a lab holds. [EXAMPLES.md](EXAMPLES.md) lists reports from the community that show the ideas below in practice, and [case-manifest.schema.json](case-manifest.schema.json) is the schema for a lab's manifest. The cdxgen and OWASP dep-scan projects share this format.

## Where a lab lives

- **In the issue.** A small lab (a few files and one command) can go straight into the lab report form.
- **In your own repository.** Larger labs are best kept where you control them, with your name, licence and write-up. Link to the folder with a permalink pinned to a commit, and give the SHA-256 of the files the maintainers should take, so the same input can be used again. The [AppSecLab notes](https://github.com/appseclab-io/notes) are an example: each folder holds a published note's code, commands and raw results.
- **In a pull request.** A lab that is ready to become a test can go into the repository's `test/data`, with its manifest.

## What a lab holds

1. **A README** that says what the lab tests, the one command that runs it, the versions it ran on (tool version or commit, plugin versions, runtime, operating system and architecture), and a Limits section for anything it does not show. If a step needs the network, root or a privileged container, say so and keep that step in a script of its own.
2. **A generator** that writes the inputs, rather than opaque binary files. Use a fixed seed so that two runs write the same bytes, or record the digests when they cannot. Small, fixed files that a generator cannot write, such as a lockfile from a real project, are fine with their source and licence.
3. **An oracle** that gives the right answer without the tool under test. Good oracles are another reader of the same file (OpenSSL, LibreSSL and pyca/cryptography for a certificate), the package manager's own view (`npm ls --all --json`, `pip inspect`, `mvn dependency:tree`), a run of the code itself (does this call really use RSA-OAEP with SHA-256?), or the text of a standard. Record the oracle's version, because runtimes change what they accept.
4. **Controls.** Cases where the output must *not* contain something: a file that names an algorithm without using it, a package that is declared but never installed, a file that is not code at all. Without controls a lab only finds what is missing and never what is wrong.
5. **A manifest** with one entry per case: the file, the values of its axes, what the oracle found, what the output must contain and must not contain, and whether the case is open. It follows [case-manifest.schema.json](case-manifest.schema.json).
6. **Your own results**, as raw output with the date and versions, so a later run can be compared with yours.

## Grids

A grid is a lab whose cases are every combination of a few axes, for example eight RSA calls, sixteen ways to reach the function and sixteen ways to write the algorithm's name. Grids find the combinations nobody thought to write by hand. Keep the full grid reproducible from its generator, and offer a subset that covers every value of every axis, small enough to run on each pull request. The full grid can run where and when the maintainers choose.

## Test the oracle too

An oracle can be wrong. Change some cases on purpose, for example swap the padding or the key size, and check that the oracle notices. Lab 021 of the AppSecLab notes does this in `mutants.mjs`.

## Open cases

A case whose expected output the tool does not produce today is kept, with `"status": "open"` and a link to its issue. A runner then reports each case in one of four states: right, wrong, still open, or fixed (an open case that now passes, which means the status should change). That way a lab keeps recording a known gap, and shows the moment it is fixed, without anyone having to remember to add a test.

## Retests

Give the lab one command that runs it against a given checkout, image or release. Before a release the maintainers may add the `retest-wanted` label to an issue and ask lab authors to rerun their labs; a retest that finds a regression is credited like the original report.

## How a lab becomes a test

Once a maintainer has reproduced a lab, the issue gets the `confirmed` label. The cases that should run in CI are copied into the repository with their manifest, keeping the author's name and a link to the source, and the issue gets `promoted-to-test`. The commits that do this, and the fix itself, credit the author with `Reported-by` or `Helped-by` as described in [CONTRIBUTING.md](../CONTRIBUTING.md#crediting-others). Large grids stay in the author's repository or in an OCI artifact described by a [corpus manifest](../plans/README.md#corpus-manifests), and run outside CI.

## Safety

- Labs are read as untrusted input. Do not include live credentials, private keys that protect anything real, or anyone's personal data.
- Code or dependencies that are vulnerable on purpose must be marked as such in the README, and must not be installed or deployed by the lab.
- A lab that finds a security vulnerability in the tool itself is a private report: follow [SECURITY.md](../SECURITY.md) instead of publishing it.
- State the licence of everything in the lab. Do not copy code or data that you do not have the right to share.
