import { describe, expect, it } from 'vitest';
import {
  childEnv,
  desktopExecQuote,
  launchCommand,
  macAppBundle,
  profilesRootFor,
  findClaudeExecutable,
  findDefaultDataDir,
  isProfileRunning,
  launchArgs,
  type LockProbe,
  type PlatformEnv,
} from '../src/core/platform';

function env(os: PlatformEnv['os'], existing: string[], dirs: Record<string, string[]> = {}): PlatformEnv {
  const set = new Set(existing);
  return {
    os,
    home: os === 'win32' ? 'C:\\Users\\ada' : '/home/ada',
    env: os === 'win32' ? { LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local', APPDATA: 'C:\\Users\\ada\\AppData\\Roaming' } : {},
    exists: (p) => set.has(p),
    list: (d) => dirs[d] ?? [],
  };
}

describe('findClaudeExecutable', () => {
  it('prefers the Microsoft Store alias on Windows', () => {
    const alias = 'C:\\Users\\ada\\AppData\\Local\\Microsoft\\WindowsApps\\claude-desktop-msstore.exe';
    const squirrel = 'C:\\Users\\ada\\AppData\\Local\\AnthropicClaude\\claude.exe';
    expect(findClaudeExecutable(env('win32', [squirrel, alias]))).toBe(alias);
    expect(findClaudeExecutable(env('win32', [squirrel]))).toBe(squirrel);
  });

  it('finds any execution alias the Claude package registers, whatever its name', () => {
    const apps = 'C:\\Users\\ada\\AppData\\Local\\Microsoft\\WindowsApps';
    const pkg = 'AnthropicPBC.Claude_fnn82j28hfe8t';
    const alias = `${apps}\\${pkg}\\claude-next.exe`;
    const p = env('win32', [alias], { [apps]: [pkg, 'python.exe'], [`${apps}\\${pkg}`]: ['claude-next.exe'] });
    expect(findClaudeExecutable(p)).toBe(alias);
  });

  it('falls back to launching the installed package when its alias is switched off', () => {
    const packages = 'C:\\Users\\ada\\AppData\\Local\\Packages';
    const p = env('win32', [], { [packages]: ['Microsoft.Paint_8wekyb3d8bbwe', 'AnthropicPBC.Claude_fnn82j28hfe8t'] });
    expect(findClaudeExecutable(p)).toBe('shell:AppsFolder\\AnthropicPBC.Claude_fnn82j28hfe8t!Claude');
    expect(findClaudeExecutable(env('win32', []))).toBeNull();
  });

  it('prefers a real alias over the package fallback', () => {
    const alias = 'C:\\Users\\ada\\AppData\\Local\\Microsoft\\WindowsApps\\claude-desktop-msstore.exe';
    const p = env('win32', [alias], { 'C:\\Users\\ada\\AppData\\Local\\Packages': ['AnthropicPBC.Claude_fnn82j28hfe8t'] });
    expect(findClaudeExecutable(p)).toBe(alias);
  });

  it('finds the macOS app bundle binary', () => {
    expect(findClaudeExecutable(env('darwin', ['/Applications/Claude.app/Contents/MacOS/Claude']))).toBe(
      '/Applications/Claude.app/Contents/MacOS/Claude',
    );
  });

  it('never mistakes the Claude Code CLI for the desktop app on Linux', () => {
    expect(findClaudeExecutable(env('linux', ['/usr/bin/claude', '/home/ada/.local/bin/claude']))).toBeNull();
    expect(findClaudeExecutable(env('linux', ['/usr/bin/claude-desktop']))).toBe('/usr/bin/claude-desktop');
  });
});

describe('findDefaultDataDir', () => {
  it('finds the packaged Windows profile under Claude-Data', () => {
    const base = 'C:\\Users\\ada\\AppData\\Local\\Claude-Data';
    const dir = `${base}\\anthropicpbc.claude_fnn82j28hfe8t`;
    const p = env('win32', [`${dir}\\Local State`], { [base]: ['anthropicpbc.claude_fnn82j28hfe8t', 'other'] });
    expect(findDefaultDataDir(p)).toBe(dir);
  });

  it('falls back to the classic Roaming folder', () => {
    const p = env('win32', ['C:\\Users\\ada\\AppData\\Roaming\\Claude\\Local State']);
    expect(findDefaultDataDir(p)).toBe('C:\\Users\\ada\\AppData\\Roaming\\Claude');
  });

  it('uses ~/.config/Claude on Linux and Application Support on macOS', () => {
    expect(findDefaultDataDir(env('linux', ['/home/ada/.config/Claude/Local State']))).toBe('/home/ada/.config/Claude');
    expect(findDefaultDataDir(env('darwin', ['/home/ada/Library/Application Support/Claude/Local State']))).toBe(
      '/home/ada/Library/Application Support/Claude',
    );
  });
});

describe('launchArgs and childEnv', () => {
  it('passes no flags for the default profile and a data dir otherwise', () => {
    expect(launchArgs(null)).toEqual([]);
    expect(launchArgs('/p/x y')).toEqual(['--user-data-dir=/p/x y']);
  });

  it('strips Electron, Vite and data-dir overrides from the child environment', () => {
    const out = childEnv({
      PATH: '/bin',
      ELECTRON_RUN_AS_NODE: '1',
      electron_enable_logging: '1',
      VITE_X: 'y',
      NODE_OPTIONS: '--inspect',
      CLAUDE_USER_DATA_DIR: '/tmp/x',
      HOME: '/home/ada',
      EMPTY: undefined,
    });
    expect(out).toEqual({ PATH: '/bin', HOME: '/home/ada' });
  });
});

describe('isProfileRunning', () => {
  const probe = (over: Partial<LockProbe>): LockProbe => ({
    os: 'win32',
    hostname: 'desk',
    openForWrite: () => null,
    readLink: () => null,
    pidAlive: () => false,
    ...over,
  });

  it('on Windows treats a locked lockfile as running and a missing one as closed', () => {
    expect(isProfileRunning('C:\\p', probe({ openForWrite: () => 'EBUSY' }))).toBe(true);
    expect(isProfileRunning('C:\\p', probe({ openForWrite: () => 'ENOENT' }))).toBe(false);
    expect(isProfileRunning('C:\\p', probe({ openForWrite: () => null }))).toBe(false);
  });

  it('on POSIX reads the SingletonLock symlink and checks the pid', () => {
    const posix = { os: 'linux' as const, readLink: () => 'desk-4242' };
    expect(isProfileRunning('/p', probe({ ...posix, pidAlive: (pid) => pid === 4242 }))).toBe(true);
    expect(isProfileRunning('/p', probe({ ...posix, pidAlive: () => false }))).toBe(false);
    expect(isProfileRunning('/p', probe({ os: 'darwin', readLink: () => null }))).toBe(false);
    // A stale lock from an old hostname (macOS renames hosts per network) must not stick.
    expect(isProfileRunning('/p', probe({ os: 'darwin', readLink: () => 'old-host-12', pidAlive: () => false }))).toBe(false);
  });
});

describe('profilesRootFor', () => {
  it('keeps Windows profiles outside AppData, away from Store-app virtualization', () => {
    expect(profilesRootFor(env('win32', []), 'C:\\Users\\ada\\AppData\\Roaming\\Account Switcher for Claude')).toBe('C:\\Users\\ada\\.account-switcher\\profiles');
  });

  it('uses the app data folder on macOS and Linux', () => {
    expect(profilesRootFor(env('linux', []), '/home/ada/.config/Account Switcher for Claude')).toBe('/home/ada/.config/Account Switcher for Claude/profiles');
  });
});

describe('launchCommand', () => {
  it('starts macOS apps through LaunchServices so Claude is not a child of the switcher', () => {
    expect(launchCommand('darwin', '/Applications/Claude.app/Contents/MacOS/Claude', '/p/1')).toEqual({
      file: '/usr/bin/open',
      args: ['-n', '-a', '/Applications/Claude.app', '--args', '--user-data-dir=/p/1'],
    });
    expect(launchCommand('darwin', '/Applications/Claude.app/Contents/MacOS/Claude', null)).toEqual({
      file: '/usr/bin/open',
      args: ['-n', '-a', '/Applications/Claude.app'],
    });
  });

  it('runs the executable directly elsewhere', () => {
    expect(launchCommand('win32', 'C:\\x\\claude.exe', 'C:\\p')).toEqual({ file: 'C:\\x\\claude.exe', args: ['--user-data-dir=C:\\p'] });
  });

  it('activates a Windows package target through PowerShell with literal arguments', () => {
    const target = 'shell:AppsFolder\\AnthropicPBC.Claude_fnn82j28hfe8t!Claude';
    const cmd = launchCommand('win32', target, "C:\\Users\\o'neil\\.account-switcher\\profiles\\1", 'C:\\Windows');
    expect(cmd.file).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    expect(cmd.args.at(-1)).toBe(
      `Start-Process -FilePath '${target}' -ArgumentList '"--user-data-dir=C:\\Users\\o''neil\\.account-switcher\\profiles\\1"'`,
    );
    expect(launchCommand('win32', target, null).args.at(-1)).toBe(`Start-Process -FilePath '${target}'`);
    expect(() => launchCommand('win32', target, 'C:\\a"b')).toThrow();
  });

  it('finds the bundle only for real .app paths', () => {
    expect(macAppBundle('/Applications/Claude.app/Contents/MacOS/Claude')).toBe('/Applications/Claude.app');
    expect(macAppBundle('/usr/local/bin/claude-desktop')).toBeNull();
  });
});

describe('desktopExecQuote', () => {
  it('applies Exec quoting, string escaping and field-code escaping', () => {
    expect(desktopExecQuote('/opt/Lanes/lanes')).toBe('"/opt/Lanes/lanes"');
    expect(desktopExecQuote('/home/a b/Lanes $1 "x".AppImage')).toBe('"/home/a b/Lanes \\\\$1 \\\\"x\\\\".AppImage"');
    expect(desktopExecQuote('/apps/100%/Lanes')).toBe('"/apps/100%%/Lanes"');
  });

  it('refuses paths that could inject extra lines', () => {
    expect(() => desktopExecQuote('/tmp/x\nExec=evil')).toThrow(/control/);
  });
});
