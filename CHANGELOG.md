# Changelog

## Unreleased

- Launch, quit and launch-at-login fixes.
- Release pipeline: signing secrets reach only the job for their own system (Azure on Windows, Apple on macOS); safer uploads; actions pinned to commits.
- Docs: accurate update and build claims (Node 22.12); direct download links in the README.

## 0.1.3 (2026-11-29)

- macOS: the app is called "Account Switcher for Claude" in Finder, the Dock and macOS prompts.
- macOS: the DMG window shows how to install and the one-time Open Anyway step.
- Clickable credits on the main screen and in Settings.
- The release workflow creates exactly one draft per version.

## 0.1.2 (2026-11-29)

- macOS: fixed "the app is damaged, Move to Trash"; every release is checked on a real Mac.
- One Mac download for Apple silicon and Intel.
- Finds Claude however it is installed on Windows, including the Microsoft Store version.
- Updates itself from GitHub Releases (Windows and AppImage); macOS and .deb show a notice.
- Download file names carry no version, so links always point at the newest release.

## 0.1.1 (2026-11-29)

- Finds Claude however it is installed, and checks GitHub Releases for updates.

## 0.1.0 (2026-11-29)

- First release: several Claude accounts signed in on one computer, one-click switching, tray menu, profile icons and colours, auto-start, and switching from inside Claude through the optional extension.
