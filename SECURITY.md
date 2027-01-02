# Security policy

This policy applies to every repository in the cdxgen organization that does not have its own SECURITY.md.

## Findings to report as a public issue

Some faults that crafted input can trigger are ordinary bugs, even when somebody caused them on purpose. Please open a public issue for them in the repository concerned, with the "Adversarial review" form where it has one, and do not email us or open a security advisory:

- **Wrong or incomplete output**: files in a project, a container image or a root file system make the tool leave out a package or program, or state something false about it, with or without a warning.
- **A crash**: a file ends a local run without a result.
- **A slow or large run**: a small input makes a local run take far more time, memory or disk space than it should, for example through a regular expression that backtracks (ReDoS).

Use the private route below when the same input also runs code, reads or writes files outside the directories the tool was given, leaks credentials, reaches hosts that are not allowed, gets around a sandbox or secure mode, or makes a signature check accept altered data. The same goes for a fault that a remote client can use against a running service. When in doubt, report it privately.

This applies to people and to AI agents that file reports. Run the reproducer yourself once before you file it.

## Reporting a vulnerability

Please do not report any other security issue in public issues, discussions or pull requests. Instead, email [cloud@appthreat.com](mailto:cloud@appthreat.com) with the word **"SECURITY"** in the subject line. Include:

- the affected repository and version
- steps to reproduce the issue, or a proof of concept
- what an attacker could do with it

We will acknowledge your report, keep you informed while we triage and fix it, and coordinate disclosure with you. Fixed issues are published as GitHub Security Advisories, with a CVE where appropriate.

Reports must describe a real, reproducible issue. We may close reports that we cannot reproduce, including unverified AI-generated reports, without further reply.

Please report vulnerabilities in third-party dependencies to their maintainers.
