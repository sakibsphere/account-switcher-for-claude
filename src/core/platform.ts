import path from 'node:path';
import { PRODUCT_NAME, PROFILES_DIR_NAME } from '../shared/brand';

export type Os = 'win32' | 'darwin' | 'linux';

export interface PlatformEnv {
  os: Os;
  home: string;
  env: Record<string, string | undefined>;
  /** True if something exists at this path (file, dir or Windows app execution alias). */
  exists(p: string): boolean;
  /** Directory entries, or [] when the directory is missing. */
  list(dir: string): string[];
}

function winPath(...parts: string[]): string {
  return path.win32.join(...parts);
}

/** Package family prefix of the Claude desktop app's MSIX package (Store and direct download). */
export const CLAUDE_PACKAGE_PREFIX = 'anthropicpbc.claude_';
/** The application id inside that package (AppxManifest `Application Id`). */
export const CLAUDE_PACKAGE_APP_ID = 'Claude';
/** Prefix of a "launch by package" target: Windows activates the app with its package identity. */
export const APPS_FOLDER_PREFIX = 'shell:AppsFolder\\';

/** True for a "shell:AppsFolder\<family>!<app>" target instead of a file path. */
export function isPackageTarget(target: string): boolean {
  return target.startsWith(APPS_FOLDER_PREFIX);
}

/**
 * Places the official Claude desktop app installs to, most specific first.
 * Plain `claude` on PATH is deliberately ignored: on most machines that is the
 * Claude Code CLI, not the desktop app.
 */
export function claudeExecutableCandidates(p: PlatformEnv): string[] {
  if (p.os === 'win32') {
    const local = p.env.LOCALAPPDATA ?? winPath(p.home, 'AppData', 'Local');
    const programFiles = p.env.ProgramFiles ?? 'C:\\Program Files';
    const windowsApps = winPath(local, 'Microsoft', 'WindowsApps');
    // Every execution alias the Claude package registers, whatever its name: the Store build
    // uses claude-desktop-msstore.exe, other channels and future versions may use another.
    const packageAliases = p
      .list(windowsApps)
      .filter((name) => name.toLowerCase().startsWith(CLAUDE_PACKAGE_PREFIX))
      .flatMap((dir) =>
        p
          .list(winPath(windowsApps, dir))
          .filter((name) => name.toLowerCase().endsWith('.exe'))
          .map((name) => winPath(windowsApps, dir, name)),
      );
    return [
      // MSIX build: the execution alias keeps package identity.
      winPath(windowsApps, 'claude-desktop-msstore.exe'),
      winPath(windowsApps, 'claude-desktop.exe'),
      ...packageAliases,
      // Squirrel installer build: the stub forwards arguments to the newest app-x.y.z.
      winPath(local, 'AnthropicClaude', 'claude.exe'),
      winPath(local, 'Programs', 'Claude', 'Claude.exe'),
      winPath(local, 'Programs', 'AnthropicClaude', 'claude.exe'),
      winPath(programFiles, 'Claude', 'Claude.exe'),
      winPath(programFiles, 'AnthropicClaude', 'claude.exe'),
    ];
  }
  if (p.os === 'darwin') {
    return [
      '/Applications/Claude.app/Contents/MacOS/Claude',
      path.posix.join(p.home, 'Applications', 'Claude.app', 'Contents', 'MacOS', 'Claude'),
    ];
  }
  return [
    '/usr/bin/claude-desktop',
    '/usr/local/bin/claude-desktop',
    '/opt/Claude/claude-desktop',
    '/opt/Claude/claude',
    path.posix.join(p.home, '.local', 'bin', 'claude-desktop'),
  ];
}

/**
 * Windows fallback when the package is installed but has no execution alias (aliases can be
 * switched off in Settings > Apps > Advanced app settings). The package's data folder under
 * %LOCALAPPDATA%\Packages is named after its family name, which is all activation needs.
 */
export function findClaudePackageTarget(p: PlatformEnv): string | null {
  if (p.os !== 'win32') return null;
  const local = p.env.LOCALAPPDATA ?? winPath(p.home, 'AppData', 'Local');
  const family = p
    .list(winPath(local, 'Packages'))
    .find((name) => name.toLowerCase().startsWith(CLAUDE_PACKAGE_PREFIX) && /^[\w.-]+$/.test(name));
  return family ? `${APPS_FOLDER_PREFIX}${family}!${CLAUDE_PACKAGE_APP_ID}` : null;
}

/** A file to run, or (Windows) a "shell:AppsFolder\..." package target. */
export function findClaudeExecutable(p: PlatformEnv): string | null {
  return claudeExecutableCandidates(p).find((c) => p.exists(c)) ?? findClaudePackageTarget(p);
}

/**
 * Where Claude keeps its own (default) profile. Needed only to show whether the
 * default account is running; this app never reads anything else from it.
 */
export function defaultDataDirCandidates(p: PlatformEnv): string[] {
  if (p.os === 'win32') {
    const local = p.env.LOCALAPPDATA ?? winPath(p.home, 'AppData', 'Local');
    const roaming = p.env.APPDATA ?? winPath(p.home, 'AppData', 'Roaming');
    const modern = winPath(local, 'Claude-Data');
    const packaged = p
      .list(modern)
      .filter((name) => name.toLowerCase().startsWith('anthropicpbc.claude_'))
      .map((name) => winPath(modern, name));
    return [...packaged, modern, winPath(roaming, 'Claude')];
  }
  if (p.os === 'darwin') {
    return [path.posix.join(p.home, 'Library', 'Application Support', 'Claude')];
  }
  const config = p.env.XDG_CONFIG_HOME ?? path.posix.join(p.home, '.config');
  return [path.posix.join(config, 'Claude')];
}

export function findDefaultDataDir(p: PlatformEnv): string | null {
  const sep = p.os === 'win32' ? path.win32 : path.posix;
  return (
    defaultDataDirCandidates(p).find((dir) => p.exists(sep.join(dir, 'Local State'))) ?? null
  );
}

/** Where this app keeps profiles.json (Electron's userData for the product name). */
export function appDataDir(p: PlatformEnv): string {
  if (p.os === 'win32') {
    return winPath(p.env.APPDATA ?? winPath(p.home, 'AppData', 'Roaming'), PRODUCT_NAME);
  }
  if (p.os === 'darwin') return path.posix.join(p.home, 'Library', 'Application Support', PRODUCT_NAME);
  return path.posix.join(p.env.XDG_CONFIG_HOME ?? path.posix.join(p.home, '.config'), PRODUCT_NAME);
}

/** Arguments for starting Claude. The default profile gets none, so Claude behaves as usual. */
export function launchArgs(dataDir: string | null): string[] {
  return dataDir === null ? [] : [`--user-data-dir=${dataDir}`];
}

/**
 * Where each account's Claude profile folder lives.
 *
 * Windows: outside AppData on purpose. The Microsoft Store build of Claude runs with
 * file-system write virtualization, which splits anything it writes under AppData
 * between the real folder and a hidden per-package copy. That breaks "is it open"
 * detection and leaves sign-in data behind on removal. The user profile folder is
 * not virtualized, so `%USERPROFILE%\.account-switcher\profiles` keeps everything in one place.
 */
export function profilesRootFor(p: PlatformEnv, appData: string): string {
  if (p.os === 'win32') return winPath(p.home, PROFILES_DIR_NAME, 'profiles');
  return path.posix.join(appData, 'profiles');
}

/** "/Applications/Claude.app/Contents/MacOS/Claude" -> "/Applications/Claude.app", else null. */
export function macAppBundle(executable: string): string | null {
  const match = /^(.*?\.app)\/Contents\/MacOS\/[^/]+$/.exec(executable);
  return match ? match[1]! : null;
}

/**
 * The command that starts Claude. On macOS, apps are started through LaunchServices
 * (`open -n -a`) so Claude is its own app, not a child of this one; otherwise macOS
 * would attribute Claude's permission prompts to the switcher.
 */
export function launchCommand(
  os: Os,
  executable: string,
  dataDir: string | null,
  systemRoot = 'C:\\Windows',
): { file: string; args: string[] } {
  const args = launchArgs(dataDir);
  if (os === 'win32' && isPackageTarget(executable)) {
    // Package activation passes arguments through (ShellExecute with parameters); Windows
    // PowerShell's Start-Process is the built-in way to reach it. Values are single-quoted
    // literals, so nothing in them is interpreted. The whole switch is quoted as one token:
    // activation drops quotes placed inside it, which would split a path with spaces.
    if (dataDir !== null && /["\r\n]/.test(dataDir)) throw new Error('Invalid account folder.');
    const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
    const command =
      `Start-Process -FilePath ${lit(executable)}` +
      (dataDir === null ? '' : ` -ArgumentList ${lit(`"--user-data-dir=${dataDir}"`)}`);
    return {
      file: path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', command],
    };
  }
  const bundle = os === 'darwin' ? macAppBundle(executable) : null;
  if (bundle) return { file: '/usr/bin/open', args: ['-n', '-a', bundle, ...(args.length ? ['--args', ...args] : [])] };
  return { file: executable, args };
}

/**
 * Quote a path for the Exec line of a freedesktop .desktop file. Two layers apply:
 * Exec quoting (escape " ` $ \ inside double quotes) and then the general string
 * escaping of .desktop values (\ becomes \\). Field codes need % doubled.
 */
export function desktopExecQuote(value: string): string {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error('Path contains control characters.');
  const execQuoted = `"${value.replace(/(["`$\\])/g, '\\$1')}"`;
  return execQuoted.replace(/\\/g, '\\\\').replace(/%/g, '%%');
}

/**
 * Environment for the Claude child process: ours minus anything Electron or
 * dev tooling set, so Claude never starts in Node mode or inherits our flags.
 */
export function childEnv(env: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    const upper = key.toUpperCase();
    if (upper.startsWith('ELECTRON_') || upper.startsWith('VITE_') || upper === 'NODE_OPTIONS') {
      continue;
    }
    if (upper === 'CLAUDE_USER_DATA_DIR') continue;
    out[key] = value;
  }
  return out;
}

export interface LockProbe {
  os: Os;
  /** Windows: try to open a file for writing. Return the error code, or null on success. */
  openForWrite(p: string): string | null;
  /** POSIX: read a symlink target, or null when missing. */
  readLink(p: string): string | null;
  /** POSIX: true if a process with this pid is alive. */
  pidAlive(pid: number): boolean;
  hostname: string;
}

/**
 * Chromium's single-instance lock tells us whether a profile is open:
 * - Windows: `lockfile` is held without write sharing and deleted on exit.
 * - macOS/Linux: `SingletonLock` is a symlink to "<hostname>-<pid>".
 */
export function isProfileRunning(dataDir: string, probe: LockProbe): boolean {
  if (probe.os === 'win32') {
    const code = probe.openForWrite(path.win32.join(dataDir, 'lockfile'));
    return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
  }
  const target = probe.readLink(path.posix.join(dataDir, 'SingletonLock'));
  if (target === null) return false;
  const match = /^(.*)-(\d+)$/.exec(target);
  if (!match) return false;
  // The hostname part is ignored on purpose: macOS hostnames change with the network, and a
  // stale lock from an old hostname would otherwise show the account as open forever.
  return probe.pidAlive(Number(match[2]));
}
