import { app, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { ActionResult, UpdateState } from '../shared/types';
import { log } from './log';

/** Where people download new versions by hand (macOS without signing, .deb). */
export const RELEASES_URL = 'https://github.com/sakibsphere/account-switcher-for-claude/releases/latest';

const FIRST_CHECK_MS = 15 * 1000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * In-app updates from GitHub Releases (the feed electron-builder publishes as latest*.yml).
 *
 * - Windows (NSIS) and Linux AppImage: the new version downloads in the background, is
 *   checked against the SHA-512 in the release feed, and installs when the app quits or
 *   when the user picks "Restart to update".
 * - macOS and .deb: the app can't replace itself (macOS refuses unsigned updates, .deb
 *   belongs to the package manager), so it only says a new version is out and opens the
 *   release page.
 *
 * This is the app's only network use, and it can be switched off in Settings.
 */
export class Updater {
  private state: UpdateState;
  private timer: NodeJS.Timeout | null = null;
  private readonly listeners = new Set<(state: UpdateState) => void>();
  private readonly canInstall: boolean;

  constructor(private readonly enabled: () => boolean) {
    this.canInstall = process.platform === 'win32' || (process.platform === 'linux' && Boolean(process.env.APPIMAGE));
    this.state = app.isPackaged ? { status: 'idle' } : { status: 'unsupported' };
    if (!app.isPackaged) return;

    autoUpdater.autoDownload = this.canInstall;
    autoUpdater.autoInstallOnAppQuit = this.canInstall;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = null;

    autoUpdater.on('checking-for-update', () => this.set({ status: 'checking' }));
    autoUpdater.on('update-not-available', () => this.set({ status: 'up-to-date', checkedAt: new Date().toISOString() }));
    autoUpdater.on('update-available', (info) => {
      log('update available', { version: info.version });
      this.set(
        this.canInstall
          ? { status: 'downloading', version: info.version, percent: 0 }
          : { status: 'available', version: info.version, manual: true },
      );
    });
    autoUpdater.on('download-progress', (p) => {
      if (this.state.status === 'downloading') this.set({ ...this.state, percent: Math.round(p.percent) });
    });
    autoUpdater.on('update-downloaded', (info) => {
      log('update downloaded', { version: info.version });
      this.set({ status: 'ready', version: info.version });
    });
    autoUpdater.on('error', (err) => {
      log('update error', err);
      this.set({ status: 'error', message: friendly(err) });
    });
  }

  /** Start the background schedule: a first check shortly after launch, then every 6 hours. */
  start(): void {
    if (!app.isPackaged || this.timer) return;
    const tick = () => {
      if (this.enabled()) void this.check();
    };
    setTimeout(tick, FIRST_CHECK_MS).unref();
    this.timer = setInterval(tick, CHECK_EVERY_MS);
    this.timer.unref();
  }

  get current(): UpdateState {
    return this.state;
  }

  async check(): Promise<UpdateState> {
    if (!app.isPackaged) return this.state;
    // Don't restart a download or throw away one that is ready to install.
    if (this.state.status === 'checking' || this.state.status === 'downloading' || this.state.status === 'ready') {
      return this.state;
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      this.set({ status: 'error', message: friendly(err) });
    }
    return this.state;
  }

  async install(): Promise<ActionResult> {
    if (this.state.status === 'ready') {
      // Quit our windows and run the installer silently, then start the new version.
      setImmediate(() => autoUpdater.quitAndInstall(true, true));
      return { ok: true, value: undefined };
    }
    if (this.state.status === 'available' && this.state.manual) {
      await shell.openExternal(RELEASES_URL);
      return { ok: true, value: undefined };
    }
    return { ok: false, error: 'No update is ready yet.' };
  }

  onChange(listener: (state: UpdateState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(next: UpdateState): void {
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }
}

function friendly(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|ERR_INTERNET_DISCONNECTED|net::/i.test(text)) {
    return 'Could not reach GitHub. Check your internet connection.';
  }
  if (/sha512|checksum/i.test(text)) return 'The download did not match the release and was discarded.';
  return 'The update check failed. Try again later.';
}
