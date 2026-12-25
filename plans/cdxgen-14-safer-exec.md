# What cdxgen 14 needs from safer-exec 2.0

This is a hand-off to the safer-exec 2.0 work. It was written against the `feat/contract-2` branch at 9b5819e and safer-exec 1.4.5. cdxgen will be a direct client of contract 2, as chennai is. Contract 2 already covers most of what cdxgen needs: strict configs, `--describe`, the isolation and exit records, and standard input.

P0 blocks a cdxgen default. P1 is needed for a good 14.0.0. P2 can follow.

| # | Priority | Need | Evidence in cdxgen or safer-exec |
| --- | --- | --- | --- |
| S1 | P0 | A strict run that names which protections it can do without, or which it requires, including the namespace ones | `acceptReduced` allows only `host-filtering`, `listen-address` and `url-rules`. Default Docker blocks user namespaces, and `--strict` refuses reduced mode. cdxgen would require files, network and seccomp, and accept missing namespaces. Checking the isolation record afterwards is too late, since the command starts right after it. |
| S2 | P0 | Allow hidden files below a named folder, for reading and writing | A project contains `.github`, `.npmrc` and `.cargo`. `allowHidden` opens every hidden path that a grant covers, there is no equivalent of `hiddenReadPaths` for writing, and on macOS `hiddenReadPaths` has no effect (see the defect below). |
| S3 | P0 | Report the hosts the proxy refused without the full audit | On macOS `enableAudit` reads the system log after each run, which takes seconds. `lib/inventory/confinedRunner.js` works around this by replacing the wrapper's private `_buildConfig`. |
| S4 | P1 | Paths that stay read-only, or unreadable, inside a folder that is granted for writing | A scan with installs on must write to the project but not to `.git`. `settingsPaths` are kept read-only, but they are meant for registry files. Please confirm whether they work for a folder such as `.git`, or whether a field of its own is better. |
| S5 | P1 | Lower start-up time on macOS, and a published figure per platform | Median of 11 runs of `/usr/bin/true` through the 1.4.5 npm wrapper on one arm64 Mac: 255 ms with the network off, 432 ms with the proxy. It is not known how much belongs to the wrapper. |
| S6 | P1 | Access to one named Unix socket | Pulling an image through Docker or Podman needs its socket and nothing else. The documentation read for this list does not say how a client grants one. |
| S7 | P1 | Proxy-only egress with trusted hosts on ports other than 80 and 443, on Linux | Explicit ports open them to direct connections, so `toolConfinement.js` refuses to run such tools. Internal registries often use 8081 or 8443. |
| S8 | P1 | A statement on Windows Server and CI runners | Windows Server is not on MXC's supported list, and GitHub's Windows runners are Windows Server. cdxgen needs to know whether to test there or to refuse. |
| S9 | P1 | Contract cases and schema published with each release, with a stable location | cdxgen and chennai both copy them into their tests. |
| S10 | P2 | Engine packages for linux-arm, ppc64 and riscv64, or a statement that there will be none | cdxgen's helpers ship for them. safer-exec publishes six platform packages. |
| S11 | P2 | A way to run programs that ignore proxy settings under proxy-only egress | Maven is refused today. On Linux, sending its connections to the proxy would let it work. |
| S12 | P2 | Start a second sandbox, with fewer rights, at the request of a sandboxed client | Would let one scan give each package tool narrower access. The first design does without it. |

## A defect found on the branch

On macOS, contract 2 accepts `hiddenReadPaths` and lists `hidden-read-paths` as a feature, but the command still cannot read the path. `go/cmd/safer-exec/engine_darwin.go:1547` writes the rule that denies hidden paths after the read grants, and the last matching rule wins. Nothing allows the listed paths again, as `writeSettingsRules` does for `settingsPaths`.

It was reproduced with an engine built from 9b5819e on macOS arm64. `/bin/cat` was run on `<project>/.github/a.txt`, with the project in `readPaths`:

| Extra field | Result |
| --- | --- |
| none | `Operation not permitted`, as expected |
| `hiddenReadPaths: [<project>/.github]` | `Operation not permitted` |
| `hiddenReadPaths: [<project>/.github, <project>/.github/a.txt]` | `Operation not permitted` |
| `allowHidden: true` | the file is read |

The case `contract/cases/hidden-read.json` passes because it checks the config that the engine works out, not what a command can read. A test that runs a command would catch this.

## One behaviour to confirm

Please confirm one behaviour. `confinedRunner.js` turns exit codes 132, 137 and 153 into 1, because the 1.4.5 wrapper reports some of them as success. Contract 2's `exit` record should make this unnecessary.

**Accepting S1 to S3.** cdxgen can test these with three cases: a strict run in default Docker that succeeds when only namespaces are missing and is refused when Landlock is missing; a project whose `.github` is readable while `~/.ssh` is not; and a refused host that appears in the report on macOS with no log query.
