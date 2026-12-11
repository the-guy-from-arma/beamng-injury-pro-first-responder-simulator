# Project workflow

- Preserve installed ThunderLink/BlueLine recordings and preferences. Keep local callout audio and actual gameplay archive records out of source commits and release assets.
- Keep existing Crash History records readable; mark unavailable historical telemetry explicitly instead of inventing it.
- The user requests versioned updates pushed to GitHub. For each completed update, update VERSION and CHANGELOG.md, run relevant tests and installer checks, push the source commit, create the matching version tag and GitHub release, and attach the versioned companion ZIP. Verify the remote tag and uploaded asset.
- Use the authenticated account's GitHub no-reply identity for release commits. Do not expose a private email or change account privacy settings to bypass a rejected push.
- Remove temporary game diagnostic bootstraps and shut down temporary diagnostic services after live verification. Do not commit diagnostic tooling or snapshots containing actual gameplay records.
