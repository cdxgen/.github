# Firmware BOMs: changes to the existing plans

The five cdxgen firmware plans and four romi plans in this folder still stand. This note lists only what 14.0.0 changes in them.

| Existing plan | Change | Reason |
| --- | --- | --- |
| `cdxgen-firmware-sbom.md`, risks | romi is on the cdxgen-plugins-bin **5.0.0** milestone, not 4.5.0 | The issues moved |
| `cdxgen-firmware-sbom.md`, completeness | Use the coverage records and `helper-missing` from [cdxgen-14-accuracy.md](cdxgen-14-accuracy.md). Drop the separate firmware completeness summary. romi's diagnostics map to `unsupported`, `limit-reached` and `parse-failed`. | One way to say what is missing |
| `cdxgen-firmware-sbom.md`, romi bridge | romi runs inside the scan's sandbox when it is on, not in one of its own. It never needs the network. | A sandbox cannot start another |
| `romi-foundation.md`, layout | Add the crate `crates/romi-ident`, the command `romi identify`, and an `identities` list in `romi/1` | [cdxgen-14-binary-identity.md](cdxgen-14-binary-identity.md) |
| `cdxgen-firmware-embedded-linux.md` (cdxgen/cdxgen#4635) and `romi-embedded-linux.md` (cdxgen/cdxgen-plugins-bin#159) | Identify BusyBox, kernels, bootloaders and libc with the shared rule pack | Avoids three sets of rules |
| `cdxgen-firmware-corpus.md` | Use the scorer from the accuracy plan | Results are comparable across ecosystems |

`romi/1` should have its `identities` list and its diagnostics settled before the first release of romi, since changing them later needs a new major version of the report.

## Order

1. Scaffold romi and the `romi/1` report (cdxgen/cdxgen-plugins-bin#140), with limits (cdxgen/cdxgen-plugins-bin#141) and fuzzing (cdxgen/cdxgen-plugins-bin#142) from the first parser on.
2. Agree the BOM model (cdxgen/cdxgen#4622). Ask for outside review, for example from LVFS and fwupd maintainers, before anything emits it.
3. UEFI volumes and modules (cdxgen/cdxgen-plugins-bin#145) with the EDK II database (cdxgen/cdxgen-plugins-bin#152, cdxgen/cdxgen-plugins-bin#153). This answers the question that started the work: which images contain `UefiPxeBcDxe`?
4. SquashFS and CPIO (cdxgen/cdxgen-plugins-bin#157) with image splitting (cdxgen/cdxgen-plugins-bin#156), feeding the existing rootfs scan.
5. Embedded SBOMs (cdxgen/cdxgen-plugins-bin#151), then the remaining formats.
6. Firmware audit rules (cdxgen/cdxgen#4637 to cdxgen/cdxgen#4640).

Steps 3 and 4 are independent and can run side by side.

## The minimum for 14.0.0

- UEFI images: volumes, modules, EDK II identity, embedded SBOMs and capsules
- embedded Linux images: SquashFS, CPIO and ext4, opkg packages, and tier 1 and 2 binary identity
- both named in the BOM when part of an image could not be read

These can follow in 14.x without weakening the release: JFFS2 and UBIFS (cdxgen/cdxgen-plugins-bin#158, which already allows reporting them as unsupported), AMD PSP and Intel CSME detail (cdxgen/cdxgen-plugins-bin#147), signature facts (cdxgen/cdxgen-plugins-bin#154), and blint's deep analysis of UEFI modules (cdxgen/cdxgen#4630).
