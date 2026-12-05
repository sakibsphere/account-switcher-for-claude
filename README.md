# Account Switcher for Claude

**[Website and 75-second tour](https://claudeaccountswitcher.vercel.app) · [Download](https://github.com/sakibsphere/account-switcher-for-claude/releases/latest)**

Created by **[Nazrul Huda Sakib](https://linkedin.com/in/sakibsphere)**, published by **[Sakib's Sphere](https://sakibsphere.com)**.

Keep several Claude accounts signed in on one computer and switch between them in one click, the way browser profiles keep separate Gmail accounts apart. Accounts can run side by side, each in its own Claude window. Free and open source for Windows, macOS and Linux.

## Features

- **One-click switching.** Pick an account and its Claude window opens, already signed in. If it's already open, it comes to the front.
- **Side by side.** Every account is its own Claude window, so you can use two accounts at once.
- **Sign in once.** Each account's sign-in is kept in its own profile, so there's no verification on the next open.
- **Profile icons and names.** Choose from 24 icons or your initials, plus 10 colors, like browser profiles. Rename any account.
- **Switch from inside Claude.** The optional Claude extension understands "switch to my Work account".
- **Tray menu and auto-start.** Starts with your computer and waits in the tray. `1`-`9` and `Ctrl+N` work in the window.
- **Updates itself.** New versions download from GitHub Releases in the background and install when you quit (Windows and AppImage). On macOS and `.deb` the app tells you a new version is out.

## Install

Download the installer for your system. Each link always gets the newest build:

| System | Download | Notes |
| --- | --- | --- |
| Windows | [Account-Switcher-for-Claude-Setup.exe](https://github.com/sakibsphere/account-switcher-for-claude/releases/latest/download/Account-Switcher-for-Claude-Setup.exe) | Choose the install folder. Desktop and Start menu shortcuts are created. |
| macOS | [Account-Switcher-for-Claude-mac.dmg](https://github.com/sakibsphere/account-switcher-for-claude/releases/latest/download/Account-Switcher-for-Claude-mac.dmg) | One download for Apple silicon and Intel (macOS 12 or later). Drag it into Applications. |
| Linux | [AppImage](https://github.com/sakibsphere/account-switcher-for-claude/releases/latest/download/Account-Switcher-for-Claude-linux-x86_64.AppImage) or [.deb](https://github.com/sakibsphere/account-switcher-for-claude/releases/latest/download/Account-Switcher-for-Claude-linux-amd64.deb) | AppImage runs anywhere and updates itself; `.deb` is for Debian and Ubuntu. |

Older versions and release notes are on the [Releases](https://github.com/sakibsphere/account-switcher-for-claude/releases) page.

**First launch on macOS.** The app is not notarized by Apple yet (that needs a paid Apple Developer account), so the first time you open it macOS says it can't verify the app. Click **Done**, then open **System Settings > Privacy & Security**, scroll down and click **Open Anyway** next to Account Switcher for Claude, and confirm. macOS remembers this, so it opens normally from then on. If you prefer Terminal, `xattr -dr com.apple.quarantine "/Applications/Account Switcher for Claude.app"` does the same.

After installing, the app **starts with your computer** and waits in the tray (the menu bar on macOS). You can turn this off in Settings. It also respects your choice if you switch it off in Task Manager > Startup apps or macOS Login Items.

Uninstalling removes the app and the startup entry but keeps your account folders, so you can't lose sign-ins by accident. Delete the profiles folder (listed below) yourself if you want them gone.

## Switch accounts from inside Claude

Claude's own profile menu can't be changed by other apps: Claude blocks outside code on purpose. This tool uses Claude's **official extension system** instead.

1. Download `account-switcher-for-claude.mcpb` from the same release.
2. In Claude, open **Settings > Extensions** (or the **Extensions > Install Extension** menu) and choose the file.
3. In any chat, say *"switch to my Work account"* or *"which accounts do I have?"*

Claude asks before it uses the tool the first time. The extension only reads your account names and opens the matching Claude window. Each account is its own Claude window, so install it once in each account you want to switch *from*.

## How it works

The Claude desktop app keeps its sign-in in a profile folder. Each account you add gets its own folder, and Claude starts with it:

```
claude --user-data-dir=<profiles folder>/<account id>
```

| System | Profiles folder |
| --- | --- |
| Windows | `%USERPROFILE%\.account-switcher\profiles` (outside AppData on purpose: the Microsoft Store build of Claude virtualizes writes inside AppData, which would split an account's data in two) |
| macOS | `~/Library/Application Support/Account Switcher for Claude/profiles` |
| Linux | `~/.config/Account Switcher for Claude/profiles` |

Your usual Claude sign-in stays as the "Main" account, started with no extra flags.

## Security and privacy

| What | How |
| --- | --- |
| Sign-in data | Never read, copied, exported or uploaded. Claude keeps it encrypted with the OS keychain (DPAPI, macOS Keychain, libsecret), so a profile folder copied to another computer or user does not work. |
| Network | Only the update check: the app reads the release feed on GitHub every 6 hours and downloads a new version from there. Turn it off under Settings > Updates. No analytics. |
| Updates | Checksum-checked, not signature-checked: each download must match the SHA-512 in that release's `latest.yml` before it installs. Builds are not code-signed yet; signed builds are planned. |
| App window | Sandboxed, context isolation on, no Node access, strict Content-Security-Policy. Navigation, new windows, webviews and all web permissions are blocked. |
| Main process | A fixed list of calls. Each one checks which page sent it and validates every argument. Account ids are random UUIDs, so they can never point outside the profiles folder. |
| Files | `profiles.json` holds only names, icons, colors and timestamps. Saves are atomic, and a failed save changes nothing. Unreadable or partly invalid files are backed up before anything is overwritten. |
| Removing an account | Its folder goes to the system trash and is never hard-deleted. Removal is refused while that account's window is open. |
| Installer | Per-user install that needs no admin rights. Builds come only from this repository's GitHub Actions runners. |

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Fair use

Use each account in line with [Anthropic's terms](https://www.anthropic.com/legal). This tool is for keeping separate accounts apart (work, personal, clients), not for getting around usage limits.

## Platform support

| Platform | Claude install detected | Status |
| --- | --- | --- |
| Windows (Microsoft Store or MSIX build) | Any execution alias of the `AnthropicPBC.Claude` package, such as `claude-desktop-msstore.exe` | Tested |
| Windows (alias switched off) | The installed `AnthropicPBC.Claude` package, started through Windows app activation | Tested |
| Windows (classic installer) | `%LOCALAPPDATA%\AnthropicClaude\claude.exe` | Expected to work, untested |
| macOS | `/Applications/Claude.app` | Expected to work, untested |
| Linux | `claude-desktop` in `/usr/bin`, `/opt/Claude`, `~/.local/bin` | Expected to work, untested |

If Claude isn't found, choose its location in **Settings**. A plain `claude` on `PATH` is ignored on purpose, since that is usually the Claude Code CLI.

### Known limits

- Machine-wide features stay with whichever Claude window started first: the global shortcut (Ctrl+Alt+Space), the Chrome extension bridge and the Cowork VM service.
- Signing out of all devices on claude.ai, or a session expiring, means signing in again in that one account's window.
- A Claude update could change how profiles work. If that happens, please open an issue.

## Development

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev        # Electron app with live reload
npm run dev:web    # UI only, in a browser, with an in-memory stand-in
npm run check      # type-check, lint and unit tests
npm run dist       # installers for the current OS into release/
npm run extension  # Claude extension into release/account-switcher-for-claude.mcpb
```

```
src/core       platform detection, profile store, validation (pure, unit tested)
src/main       Electron main process: window, tray, auto-start, launching Claude
src/preload    the small, sandboxed bridge exposed as window.switcher
src/renderer   React UI
src/extension  the Claude extension (MCP server, read-only, no dependencies)
src/shared     types and product naming
build          installer customization (per-user install, uninstall cleanup)
tests          Vitest unit tests
```

### Releases and code signing

Write the notes in `release-notes/<tag>.md` (for example `release-notes/v0.1.3.md`; without one GitHub generates notes from the commits). Bump `version` in `package.json`, push a tag such as `v0.1.3`, and `.github/workflows/release.yml` builds the Windows, macOS and Linux installers plus the Claude extension on clean GitHub runners, then attaches them to a draft release together with the update feed (`latest.yml`, `latest-mac.yml`, `latest-linux.yml` and `.blockmap` files). Publishing the draft is what ships the update: installed apps see it within 6 hours, and the website's download buttons switch to it right away.

**Windows Smart App Control** (on by default on new Windows 11 PCs) blocks unsigned apps, and blocks even a single unsigned DLL. SmartScreen also warns about them, and macOS Gatekeeper refuses unsigned apps. With signing configured, every `.exe` and `.dll` is signed. Add these repository secrets:

| Secret | For |
| --- | --- |
| `AZURE_SIGNING_ENDPOINT`, `AZURE_SIGNING_ACCOUNT`, `AZURE_SIGNING_PROFILE`, `AZURE_SIGNING_PUBLISHER`, `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | Windows signing with Azure Artifact Signing (recommended) |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Or a code-signing certificate file (Windows job only) |
| `CSC_LINK`, `CSC_KEY_PASSWORD` | The Developer ID certificate (macOS job only) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | macOS notarization |

Options: Azure Artifact Signing (about US$10 a month; individuals are eligible in some countries, including Canada and the US), free signing for open-source projects through the SignPath Foundation, or an OV certificate from a certificate authority. macOS needs an Apple Developer account.

## Author

Account Switcher for Claude was designed and built by **[Nazrul Huda Sakib](https://linkedin.com/in/sakibsphere)** and is published under his brand **[Sakib's Sphere](https://sakibsphere.com)**, which makes free, open-source tools. Its other project is [GBP Sphere](https://gbpsphere.vercel.app), a free Google Business Profile audit tool.

- Author: Nazrul Huda Sakib ([LinkedIn](https://linkedin.com/in/sakibsphere), [GitHub](https://github.com/sakibsphere))
- Brand: Sakib's Sphere ([sakibsphere.com](https://sakibsphere.com))
- Website: [claudeaccountswitcher.vercel.app](https://claudeaccountswitcher.vercel.app)
- First public release: v0.1.0, 29 November 2026

To cite it, use GitHub's **Cite this repository** button (from [CITATION.cff](CITATION.cff)).

Third-party parts: font [Geist](https://github.com/vercel/geist-font) (SIL Open Font License), icons [Lucide](https://lucide.dev) (ISC).

## License

[MIT](LICENSE). Copyright (c) 2026 Nazrul Huda Sakib (Sakib's Sphere) and contributors.

You can use, change and redistribute this software, including commercially, as long as the copyright notice and the license text stay with every copy or substantial part of it. If you build on it, please say so and link back here.

An unofficial, community tool. Not made by, endorsed by or affiliated with Anthropic. Claude is a trademark of Anthropic.
