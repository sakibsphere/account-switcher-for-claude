# Contributing to Account Switcher for Claude

Thanks for helping. Bug reports, platform test results and pull requests are all welcome.

## Most useful right now

- **macOS and Linux testing.** It is tested on Windows (Microsoft Store build of Claude). If you run it on macOS or Linux, open an issue with your OS version, how Claude was installed, and whether opening two accounts side by side worked.
- **Install locations.** If Claude lives somewhere the app does not detect, add it to `claudeExecutableCandidates` in `src/core/platform.ts` with a test in `tests/platform.test.ts`. The app's log (`main.log` in its data folder, under `logs`) records where it found Claude at startup.

## Ground rules

1. The app must never read, copy, export or transmit Claude session data. Changes that touch cookies, tokens or Claude's storage files will not be merged.
2. No telemetry. The update check in `src/main/updater.ts` is the only network request; don't add others.
3. Keep the renderer sandboxed. New main-process calls go through `src/preload/index.ts` and must validate their arguments in `src/main/service.ts`.
4. Removing data goes to the system trash, never a hard delete.

## Workflow

```bash
npm install
npm run dev
npm run check   # must pass before you open a pull request
```

- Keep pure logic in `src/core` and cover it with tests.
- Use clear, specific UI copy. No emoji as icons (use `lucide-react`) and no em dashes.
- One topic per pull request. Describe what you changed and how you tested it, including which OS.

## Reporting security issues

Please do not open a public issue. See [SECURITY.md](SECURITY.md).
