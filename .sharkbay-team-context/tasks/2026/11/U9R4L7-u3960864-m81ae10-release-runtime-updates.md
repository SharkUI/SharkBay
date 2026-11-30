---
kind: sharkbay_task
taskId: U9R4L7-u3960864-m81ae10
taskTag: U9R4L7
mode: task
title: Publish SharkBay 1.0.1 with a Runtime update command
status: completed
actor: SharkUI
githubUserId: 3960864
machine: 81ae10
agent: Codex GPT-6
sessionId: 01a22c06-be2a-7463-9579-df66be2b971b
branch: main
createdAt: 2026-11-30T11:18:26Z
updatedAt: 2026-11-30T11:47:46Z
completedAt: 2026-11-30T11:47:46Z
commits:
  - 78b253f958de05eb8bd511fb3e2e09c41a6c1125
  - ec67d383297ad21ecd9bd26e078b499582dfdd9e
---

## Summary

Published SharkBay 1.0.1 as the latest stable Desktop and Runtime release. Existing 1.0.0 installations can bootstrap the updater, and later updates use the installed CLI or the same bootstrap on migrated Macs.

## Files

- src/server/cli.ts
- README.md
- docs/release.md
- CHANGELOG.md
- package.json
- package-lock.json
- docs/current-facts.md
- src/server/{main,runtime-update}.ts
- src/runtime/{application-runtime,control-server,mac-runtime-service,migration-package}.ts
- scripts/{pack-macos-migration-runtime.mjs,pack-runtime-npm.mjs,update-runtime.sh}
- scripts/verify-runtime-update.mjs
- tests/runtime-packaging.test.ts
- tests/runtime-update.test.ts
- release/v1.0.1/ and release/sharkbay-runtime* (ignored release artifacts)
- release/sharkbay-update.sh (published bootstrap)
- SharkUI/homebrew-tap: Casks/sharkbay.rb (updated by the tap workflow)

## Work

- Use GitHub Releases for both packages, with a stable Runtime upgrade entry point for 1.0.0 and later installs. Reference F8N4R6-u3960864-m81ae10, N7K4W2-u3960864-m81ae10 and C7M4P2-u3960864-m81ae10.
- Verify isolated new installations, upgrades, active sessions and recovery, then validate signed artifacts, publish 1.0.1 and verify the public channels.
- Implemented release discovery, digest checking, service detection, version staging, recovery and the legacy bootstrap. Added stable asset names and documented both installation and activation. The Apple signing identity and notarization profile are available.
- macOS migration QA caught an array update that retained old launcher arguments. Changed activation to replace the complete argument array; repeated real-service verification with the original v1.0.0 npm and migration packages.
- Committed and pushed the release to main and tag v1.0.1. Created the GitHub Release draft and started uploading nine assets.
- Verified the uploaded files and published https://github.com/SharkUI/SharkBay/releases/tag/v1.0.1 as Latest. Dispatched the Homebrew cask sync in SharkUI/homebrew-tap.
- Homebrew workflow 46412172365 audited the cask and pushed ec67d383297ad21ecd9bd26e078b499582dfdd9e to the tap.

## Verification

- Typecheck, 714 unit tests, 23 Runtime integration tests, 51 host tests and the Electron/Chrome shared Runtime scenario passed.
- Real arm64 macOS npm, migrated LaunchAgent and Linux systemd upgrades verified busy refusal with a live PTY, digest failure, automatic rollback after candidate startup failure, successful restart, preserved profile/port, new PTY and a no-op retry.
- Final Apple Silicon App, ZIP and DMG passed strict signature verification, Gatekeeper and notarization ticket checks. Release manifest sizes and SHA-512 digests match both final artifacts.
- A signed packaged Desktop connected to a freshly installed Runtime, opened a real terminal, and left it running on desktop shutdown. Repeated the final migration test with the on-disk staged record and committed decision used by real bridge installations.
- Downloaded and matched all nine public assets and the three stable download links. On an isolated Linux install, the public shell bootstrap upgraded 1.0.0 to 1.0.1, the installed CLI reported up to date and a fresh install from the stable npm tarball succeeded. The independent registered service retained its PID.
- Verified the published Homebrew cask version and SHA-256 against the released DMG. The website download buttons target the public Latest release.

## Notes

- The release is for all supported users. The current host Runtime is serving the active user session.
