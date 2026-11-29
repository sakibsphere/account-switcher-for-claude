# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub's **Report a vulnerability** button (Security tab of this repository) instead of a public issue. Include steps to reproduce and the affected version and OS. You should get a reply within seven days.

## Scope

In scope:

- Any way for web content, another process or a crafted `profiles.json` to run code through the app or reach the main process.
- Any path where the app reads, copies or sends Claude sign-in data.
- Path traversal or deletion outside the profiles folder.
- Any way to make the updater install something other than a release of this repository.

Out of scope:

- Someone who already controls your user account. They can read any app's data, including Claude's.
- Problems in the Claude desktop app itself. Report those to Anthropic.

## Design commitments

- The app never touches Claude's cookies or tokens. Each account is a separate Claude profile folder, and Claude encrypts its sign-in with the operating system keychain.
- No telemetry. The only network access is the update check against this repository's GitHub Releases. It can be turned off in Settings.
- Updates (Windows and AppImage) are checksum-checked, not signature-checked: each download must match the SHA-512 in `latest.yml` from the same GitHub release before it installs. Builds are not code-signed yet, so this protects against corrupted or swapped downloads but not against someone who can publish a release on this repository. Signed builds are planned.
- The UI runs sandboxed, with context isolation and a strict Content-Security-Policy.
