# Sandboxed scans

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen/issues/5162 |
| Owner | To be assigned |
| AI use | Pair |
| Corpus | A hostile project suite, part of D5 |

## Why

Thirty cdxgen advisories were published between 13 November and 19 December 2026. Judging by their titles, most are not memory errors. Project code ran when it should not have, paths left the project, credentials reached the wrong host, or the server shared state between clients. Each was fixed in its own place. A sandbox limits what the next one can do.

Secure mode relies today on Node's `--permission` option, whose documentation says it gives no guarantee against malicious code. It also does not exist under Bun.

## Scope

In scope: running a whole scan in a sandbox, the options, the defaults, server mode, and reporting.

Out of scope: the sandbox engine. What it needs is in [cdxgen-14-safer-exec.md](cdxgen-14-safer-exec.md).

## Approach

### One sandbox around the scan

A sandboxed command cannot start another sandbox, and starting one is slow: on one macOS arm64 machine with safer-exec 1.4.5, the median was 255 ms without network and 432 ms with the egress proxy. Wrapping each parser or file is therefore not practical. cdxgen starts itself again inside one sandbox, and a small launcher stays outside.

```mermaid
flowchart LR
  L[Launcher<br/>options, credentials] --> A[Acquire<br/>clone or pull, one host]
  A --> S[Analyse<br/>sandbox, no BOM credentials]
  S --> D[Deliver<br/>sign, write, upload]
  L --> D
```

| Step | Runs | May use |
| --- | --- | --- |
| Acquire, only for a git URL or an image | sandbox | the source host or container socket, the credentials for it, a private directory |
| Analyse | sandbox | reads the source, writes a private directory, reaches allowed hosts through the proxy |
| Deliver | launcher | signing key, upload key, output path |

The code that reads hostile input never holds the signing key or the Dependency-Track key, and never writes to the output path. The launcher checks the size of the result, parses it as JSON, then signs, writes and uploads it.

The launcher reads the command line and environment only. It never reads `.cdxgenrc` or anything else in the project, because the project must not choose its own sandbox.

### What the analyse step gets

| Resource | Grant |
| --- | --- |
| Project | read, including its hidden files such as `.github`. Write only when installs are on, never to `.git`. |
| cdxgen, its helpers and the toolchains on the `PATH` | read and run |
| Home directory | nothing by default. `--sandbox-read <path>` adds a path, for example a Maven settings file. |
| Network | through the proxy, to `CDXGEN_ALLOWED_HOSTS` when set, else to the registries of the project types in use |
| Environment | the usual filtered set. Registry credentials pass only when named with `--sandbox-env`. |
| Memory, processes, time | limits with documented defaults, where the platform has them |

With `--no-install-deps` and a source that needs no lookups, the network is off altogether.

Under `--internal-registry-only`, the scan's sandbox admits only the trusted hosts and loopback, which replaces the sandbox per tool. Tools that ignore the proxy, such as Maven, are then blocked rather than skipped, so they are reported in the same way as today.

### Options and defaults

| | `cdxgen` | Secure mode |
| --- | --- | --- |
| Default | off | on |
| `--sandbox=on` | on, refuses if it cannot be enforced | same |
| `--sandbox=off` | off | off, with a warning, and recorded in the BOM |

`CDXGEN_SANDBOX` does the same. A project's config file cannot set either.

"Enforced" means at least: file access limited to the grants, network limited to the proxy, and a system call filter where the platform has one. When one is missing, cdxgen prints which one, and what would provide it, and writes no BOM. It does not continue without protection.

The BOM records `cdx:sandbox:level` and the names of missing protections. Each refusal during the scan becomes a `sandbox-denied` coverage record, so a blocked file explains a missing component.

Node's `--permission` stays on in the secure image while that image runs on Node.js, as a second layer.

### Server mode

In secure mode each scan runs in its own sandboxed process with its own private directory. Nothing is shared between two clients except the launcher, which handles the HTTP request and the limits. This also ends the need to reset module state between scans there.

### Talking to safer-exec

cdxgen speaks contract 2 to the engine directly, through a small module, `lib/core/sandbox/engine.js`. It asks `--describe`, writes a config file, and reads the report. This replaces `confinedRunner.js`, which needs the npm wrapper, works only on Node.js, and changes one of the wrapper's private methods. It works the same under Node.js, Bun and Deno. The contract's schema and cases are copied into the tests.

### Platforms

| Platform | Expectation |
| --- | --- |
| Linux with user namespaces | full |
| Linux in default Docker | file, network and system call limits without namespaces. Needs requirement S1. |
| macOS | full for files. Hosts are enforced by the proxy. |
| Windows 11 with the August 2026 update | full, except programs that need a desktop session when run as a service |
| Older Windows, Windows Server, ppc64, riscv64, 32-bit Arm | no supported sandbox today. Secure mode refuses and says so. |

## Deliverables

### D1. Contract 2 client (cdxgen/cdxgen#5177)

Tested with a fake engine that is old, killed, silent, or sends rubbish.

### D2. Launcher and the analyse step, behind `--sandbox=on` (cdxgen/cdxgen#5178)

Done when the golden projects give the same BOM with and without the sandbox on Linux and macOS.

### D3. Acquire and deliver steps (cdxgen/cdxgen#5179)

Done when a test proves that signing and upload keys are not readable in the analyse step.

### D4. Secure mode default, the secure image and server mode (cdxgen/cdxgen#5181)

Includes a migration note for users of `cdxgen-secure`.

### D5. Hostile project suite (cdxgen/cdxgen#5180)

One project per class of past advisory: a build script that reads `~/.ssh`, a link to `/proc/self/environ`, a config file that turns installs on, a lockfile that names an internal address, a planted tool on the `PATH`, an archive bomb, and a scan that tries to read another scan's files. Each must fail inside the sandbox even when cdxgen's own check for it is switched off.

### D6. Move `--internal-registry-only` to the new client (cdxgen/cdxgen#5182)

### D7. `cdxgen-secure` built with Bun (cdxgen/cdxgen#5183)

Needs the full Bun build of `cdxgen` from the engine plan. May move to 14.x.

## Risks and open questions

- **Broken scans.** Toolchains read files in surprising places. The error has to name the refused path and the option that allows it.
- **Docker users.** If S1 is not ready, the secure image cannot be on by default. The choice is then to wait, not to weaken the rule.
- **Projects with installs on can still be changed.** On Linux an overlay could keep the real project untouched. Whether to use it by default should be decided after measuring large repositories.
- **Private registries.** Most need a file in the home directory. A preset per package manager, read-only, may be needed to avoid long command lines.

## Outcome

To be filled in when the work ends.
