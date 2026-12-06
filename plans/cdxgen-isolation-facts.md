# Workload, host and hardware isolation facts in cdxgen and cdx-hbom

| | |
| --- | --- |
| Epic | https://github.com/cdxgen/cdxgen/issues/4985 |
| Owner | @prabhu |
| AI use | Auto |
| Corpus | none; each deliverable adds positive and negative fixtures to the repository it lands in |

## Why

dep-scan is adding two analyzers that depend on facts only cdxgen and cdx-hbom can collect: host, container and agent-sandbox escape ([depscan-isolation.md](https://github.com/owasp-dep-scan/.github/blob/main/plans/depscan-isolation.md)) and CPU, memory and GPU side channels between tenants ([depscan-hardware-isolation.md](https://github.com/owasp-dep-scan/.github/blob/main/plans/depscan-hardware-isolation.md)). dep-scan writes no rules of its own, so the facts and the rules over them belong here ([dep-scan decision 0004](https://github.com/owasp-dep-scan/.github/blob/main/plans/decisions/0004-depscan-v7-delegate-to-the-toolchain.md)).

On 2026-12-06 AI agents read cdxgen master, cdx-hbom main and safer-exec main to see what is collected today:

- **Deployment files.** `parseContainerSpecData` and `parseContainerFile` (`lib/ecosystems/parsers-misc.js`) keep only image names from Kubernetes, Helm, Compose and Dockerfiles. None of `privileged`, `hostPID`, `hostNetwork`, `hostIPC`, `hostPath`, `capabilities.add`, `allowPrivilegeEscalation`, `runAsUser`, `seccompProfile`, AppArmor, `procMount`, `hostUsers`, `runtimeClassName`, GPU requests or the Dockerfile's `USER` and `RUN --mount` is recorded, and no rule pack mentions them.
- **Images.** The OCI config is read for `Env` and `Cmd` only (`oci:image:*`). `User`, `ExposedPorts`, `Entrypoint`, `Volumes` and labels are not, file capabilities (`security.capability` in layer PAX headers) are never read, and setuid flags are set only on unpackaged file components.
- **Hosts.** The OBOM's `sysctl_hardening` query covers `randomize_va_space`, `kptr_restrict` and the redirect sysctls, none of the settings that decide escape (user namespaces, `ptrace_scope`, unprivileged BPF, io_uring, `core_pattern`), and there is no setuid list, cgroup version or LSM state. The `docker_containers` rows already carry `privileged`, `security_options` and the namespace columns, but no `obom-runtime` rule reads them.
- **Agents.** The MCP inventory records `cdx:mcp:command` but not its arguments, and agent settings files are inventoried without their sandbox settings.
- **Hardware.** cdx-hbom records CPU family, model, stepping, flags and microcode, but not the kernel's vulnerability verdicts ([cdx-hbom#31](https://github.com/cdxgen/cdx-hbom/issues/31) plans them), SMT state or mitigation arguments. On Linux it records no memory type or ECC mode, because `dmidecode` runs only for the BIOS, baseboard and system and the EDAC tree is never read. Its GPU facts come from DRM only: no NVIDIA driver release, VBIOS, or ECC, MIG, compute or confidential-computing mode. No identifier it emits reaches vulnerability-db's NVIDIA rows. No rule covers mitigations, SMT, ECC or GPU sharing; `host-topology`'s HMX-006 and HMX-007 show the pattern to copy, a CPU-conditioned rule with an "unknown" sibling.

## Scope

Facts on workloads, Dockerfiles, images, hosts, running processes, agents and hardware, and three rule packs over them (`container-escape`, `hardware-isolation`, GPU sharing rules) plus additions to `obom-runtime` and the agent packs. Matching kernels, runtimes and drivers against advisories is vulnerability-db's work ([AppThreat/.github vdb-platform-matching.md](https://github.com/AppThreat/.github/blob/main/plans/vdb-platform-matching.md)); identifying runtimes and kernel modules inside binaries is blint's. Proving a side channel or an escape is out of scope.

## Approach

Facts are properties on components that already exist, or one component per workload container linked to the image it runs, each with the file and line it came from. A fact that could not be collected (no root for osquery, no `nvidia-smi`, no EDAC driver, an unrendered Helm chart) is recorded as such, and every rule that reads it has an "unknown" sibling, so a missing fact is never read as safe. Values that can hold secrets (the kernel command line, MCP arguments, environment variables) are reduced to the tokens a rule needs or redacted. Identifiers that name a person or a machine (serial numbers, host names) stay out of properties, as cdx-hbom already does.

## Deliverables

Milestones: cdxgen 14.0.0 unless stated; cdx-hbom and safer-exec have no milestones.

### D1. Workload security settings from Kubernetes, Helm, Compose and Podman files

[cdxgen#4987](https://github.com/cdxgen/cdxgen/issues/4987). One component per workload container (`cdx:k8s:workload:*`, `cdx:k8s:container:*`, `cdx:compose:service:*`), linked to its image, carrying the Pod Security Standards fields, host namespaces, `hostPath` paths, socket mounts, capabilities, seccomp and AppArmor, `procMount`, `hostUsers`, `runtimeClassName`, service account token mounting, device requests (`nvidia.com/gpu`, `nvidia.com/mig-*`, `amd.com/gpu`), DRA claims and their sharing strategy, and the NVIDIA device plugin and GPU Operator sharing configuration.

### D2. Dockerfile security facts

[cdxgen#4988](https://github.com/cdxgen/cdxgen/issues/4988). The final stage's `USER`, `RUN --security=insecure`, `RUN --mount` types, and `setcap` and setuid-granting steps, with line numbers.

### D3. Image config and file capabilities

[cdxgen#4989](https://github.com/cdxgen/cdxgen/issues/4989). `User`, `ExposedPorts`, `Entrypoint`, `Volumes` and labels from the OCI config, file capabilities from layer xattrs, and setuid flags on package-owned files too.

### D4. A `container-escape` rule pack

[cdxgen#4990](https://github.com/cdxgen/cdxgen/issues/4990). Rules over D1 to D3 and the node facts of D5: privileged, dangerous capabilities, sensitive `hostPath` and runtime sockets, `hostPID` with `SYS_PTRACE`, unconfined seccomp or AppArmor, unmasked `/proc`, escalation with a setuid binary in the image, GPU workloads on a node with a vulnerable container toolkit. ATT&CK T1611 on each rule; runs under `cdx-audit --direct-bom-audit` on a BOM that combines manifests, image and node.

### D5. Escape-relevant OBOM facts

[cdxgen#4991](https://github.com/cdxgen/cdxgen/issues/4991). User namespace, ptrace, BPF, io_uring, module loading, kexec, `core_pattern`, userfaultfd and `fs.protected_*` sysctls; `suid_bin`; container mounts and engine security options; AppArmor and SELinux state; cgroup v1 or v2; module blacklists; and the running kernel marked among the installed kernel packages, with a purl vulnerability-db matches.

### D6. `obom-runtime` rules for running containers and host preconditions

[cdxgen#4992](https://github.com/cdxgen/cdxgen/issues/4992). Privileged running containers, host namespaces, unconfined security options, socket and `/` mounts, and host preconditions such as unprivileged user namespaces without a restriction, `ptrace_scope=0`, unprivileged BPF, io_uring enabled, cgroup v1 with a writable `release_agent` and a piped `core_pattern`.

### D7. MCP launch arguments and agent sandbox settings

[cdxgen#4993](https://github.com/cdxgen/cdxgen/issues/4993). `cdx:mcp:args` with secrets redacted, `cdx:mcp:containerFlags`, `cdx:agent:sandboxMode` and `cdx:agent:permissionBypass`, and rules in the `mcp-server` and `ai-agent` packs.

### D8. Confinement in effect for running processes

[cdxgen#4994](https://github.com/cdxgen/cdxgen/issues/4994) in cdxgen and [safer-exec#27](https://github.com/cdxgen/safer-exec/issues/27) in safer-exec. An opt-in OBOM category that records, for container init processes and elevated processes, the seccomp mode, `NoNewPrivs`, effective capabilities, the AppArmor label and whether host namespaces are shared; safer-exec's diagnostics provide the probe.

### D9. A `hardware-isolation` rule pack

[cdxgen#4995](https://github.com/cdxgen/cdxgen/issues/4995). Rules over cdx-hbom's facts: a CPU vulnerability verdict of "Vulnerable", `mitigations=off` or a per-issue override, outdated microcode, SMT on with "SMT vulnerable" verdicts, ECC off on the GPUs named in NVIDIA's July 2025 Rowhammer notice or on data-centre GPUs, system memory without ECC on a server, and DDR5 modules from the vendor and date range of Phoenix (CVE-2025-6202) at low severity. Every rule has an "unknown" sibling.

### D10. GPU sharing rules

[cdxgen#4996](https://github.com/cdxgen/cdxgen/issues/4996). Over D1: time-slicing or MPS shared by workloads from more than one namespace, `failRequestsGreaterThanOne: false`, MPS without MIG, and a confidential runtime class on a cluster that enables time-slicing or MIG.

### D11. A matchable GPU driver identifier

[cdxgen#4997](https://github.com/cdxgen/cdxgen/issues/4997). A driver component linked to the GPU with `pkg:generic/nvidia/gpu_display_driver@<release>` and an operating-system qualifier, from cdx-hbom's driver release or osquery's `gpu_info`, and the vGPU software release when the host reports one.

### D12. cdx-hbom: SMT state and kernel mitigation arguments

[cdx-hbom#33](https://github.com/cdxgen/cdx-hbom/issues/33). `smt/control` and `smt/active`, and only the mitigation tokens of `/proc/cmdline`, beside the verdicts [cdx-hbom#31](https://github.com/cdxgen/cdx-hbom/issues/31) adds.

### D13. cdx-hbom: memory type, ECC mode and module vendor on Linux

[cdx-hbom#34](https://github.com/cdxgen/cdx-hbom/issues/34). From the EDAC tree without root and `dmidecode -t 16 -t 17` when permitted, with the property names Windows already uses.

### D14. cdx-hbom: GPU driver release, VBIOS and isolation modes

[cdx-hbom#35](https://github.com/cdxgen/cdx-hbom/issues/35). The NVIDIA driver release and VBIOS from `/proc/driver/nvidia`, AMD VBIOS and RAS features from sysfs, and through an opt-in `nvidia-smi -q -x`, the ECC, MIG, compute and confidential-computing modes; the Apple GPU family on macOS.

### D15. cdx-hbom: confidential-computing host and guest state

[cdx-hbom#36](https://github.com/cdxgen/cdx-hbom/issues/36). Whether the machine is a TDX or SEV-SNP host, a confidential guest, or neither, from module parameters and guest devices, without attesting.

### D16. cdx-hbom: IOMMU and Thunderbolt security

[cdx-hbom#37](https://github.com/cdxgen/cdx-hbom/issues/37). IOMMU state from `/sys/class/iommu` and the kernel arguments, and the Thunderbolt security level, beside the hypervisor facts of [cdx-hbom#31](https://github.com/cdxgen/cdx-hbom/issues/31).

## Order of work

dep-scan's isolation and hardware-isolation analyzers, the readers of these facts, come after dep-scan 7.0.0 (the maintainer's choice on 2026-12-06), so this epic and its issues, and the cdx-hbom and safer-exec issues, are Horizon Later with no milestone.

D1, D5, D12, D13 and D14 first, because every rule needs their facts. D2, D3, D7, D11 and D15 can run in parallel with them. D4, D6, D9 and D10 follow their facts; each rule lands with a positive, a negative and an "unknown" fixture. D8 and D16 last.

## Risks and open questions

- **Installed is not running.** Several kernels are installed on most hosts; D5 marks the running one, and rules read only that one.
- **Manifests are not what runs.** Admission controllers can change a workload's settings. Manifest facts describe intent; D8 describes what is in effect, and rules say which they read.
- **Helm needs rendering.** A chart that was not rendered is reported as such, with `values.yaml` defaults as the best available facts.
- **Privileges.** osquery and `dmidecode` hide data without root; the BOM records what was not collected.
- **Privileged by design.** CNI, storage and monitoring DaemonSets are privileged on purpose; the rules report them with their namespace and leave suppression to the consumer.

## Outcome

Filled in when the work ends.
