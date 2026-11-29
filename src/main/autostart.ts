import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { desktopExecQuote } from '../core/platform';
import { PRODUCT_NAME } from '../shared/brand';
import { log } from './log';

/** Flag passed when the OS starts the app at login, so it opens quietly in the tray. */
export const HIDDEN_FLAG = '--hidden';
/** Must match the value name removed by build/installer.nsh on uninstall. */
const LOGIN_ITEM_NAME = PRODUCT_NAME;

function linuxAutostartFile(): string {
  const config = process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config');
  return path.join(config, 'autostart', 'account-switcher-for-claude.desktop');
}

/** The file the OS should run: the AppImage itself when packaged that way, else our binary. */
function linuxExecutable(): string {
  return process.env.APPIMAGE ?? process.execPath;
}

/**
 * Register or remove the app as a login item. Only packaged builds register,
 * so running from source never adds a dev Electron binary to startup.
 */
export function applyLaunchAtLogin(enabled: boolean): void {
  if (!app.isPackaged) return;

  if (process.platform === 'win32' || process.platform === 'darwin') {
    app.setLoginItemSettings({ openAtLogin: enabled, name: LOGIN_ITEM_NAME, args: [HIDDEN_FLAG] });
    if (process.platform === 'win32') {
      const after = windowsLoginItem();
      log('login item written', { enabled, nowRegistered: Boolean(after), approved: after?.enabled ?? null });
    }
    return;
  }

  const file = linuxAutostartFile();
  if (!enabled) {
    fs.rmSync(file, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const entry = [
    '[Desktop Entry]',
    'Type=Application',
    `Name=${PRODUCT_NAME}`,
    'Comment=Open your Claude accounts side by side',
    `Exec=${desktopExecQuote(linuxExecutable())} ${HIDDEN_FLAG}`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
  fs.writeFileSync(file, entry, { mode: 0o644 });
}

/**
 * What the OS will actually do at next login, or null when it can't be read
 * (running from source). On Windows this honours Task Manager > Startup apps.
 */
export function osLaunchAtLogin(): boolean | null {
  if (!app.isPackaged) return null;
  if (process.platform === 'win32') {
    const ours = windowsLoginItem();
    return ours !== undefined && ours.enabled;
  }
  if (process.platform === 'darwin') return app.getLoginItemSettings().openAtLogin;
  return fs.existsSync(linuxAutostartFile());
}

/**
 * Reconcile the saved setting with the OS at startup without overriding the user:
 * - first run after install: register (the default is on);
 * - entry missing or pointing at an old install path: register again;
 * - user turned it off in Task Manager or System Settings: adopt that as "off".
 * Returns the value Settings should show.
 */
export function syncLaunchAtLogin(saved: boolean, firstRun: boolean): boolean {
  if (!app.isPackaged) return saved;
  if (process.platform === 'win32') {
    const ours = windowsLoginItem();
    log('startup sync', { saved, firstRun, found: ours ? { enabled: ours.enabled, path: ours.path } : null, exe: process.execPath });
    // The user switched it off in Task Manager > Startup apps: respect that choice.
    if (ours && !ours.enabled) return false;
    // Otherwise write the entry on every start. It is cheap and idempotent, keeps the path
    // right after a reinstall elsewhere, and does not depend on openAtLogin, which reported
    // "already registered" on the very first start launched by the installer.
    if (saved) applyLaunchAtLogin(true);
    else if (ours) applyLaunchAtLogin(false);
    return saved;
  }
  if (firstRun) {
    applyLaunchAtLogin(saved);
    return saved;
  }
  const registered = osLaunchAtLogin() === true;
  // Removed by the user in System Settings > Login Items or their desktop's startup tool.
  if (saved && !registered) return false;
  // Linux: rewrite the entry so it follows a moved AppImage.
  if (saved && process.platform === 'linux') applyLaunchAtLogin(true);
  if (!saved && registered) applyLaunchAtLogin(false);
  return saved;
}

/** Our own HKCU Run entry as Windows reports it, including Task Manager's enabled flag. */
function windowsLoginItem(): Electron.LaunchItems | undefined {
  const { launchItems = [] } = app.getLoginItemSettings({ args: [HIDDEN_FLAG] });
  return launchItems.find((item) => item.name === LOGIN_ITEM_NAME && item.scope === 'user');
}

/** True when this launch came from the OS login item rather than the user. */
export function launchedHidden(): boolean {
  // Windows and Linux login entries pass --hidden.
  if (process.argv.includes(HIDDEN_FLAG)) return true;
  // macOS: trust only what the OS reports. No uptime guess: a manual launch soon after boot
  // must open the window. On macOS 13+ this can be false for a real login launch, which then
  // shows the window; that is better than hiding it from someone who just clicked the app.
  if (process.platform === 'darwin') return app.getLoginItemSettings().wasOpenedAtLogin === true;
  return false;
}
