import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  powerMonitor,
  session,
  shell,
  Tray,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
} from 'electron';
import { ProfileStore } from '../core/store';
import { profilesRootFor } from '../core/platform';
import { APP_ID, LINKS, PRODUCT_NAME, SHORT_NAME, type LinkKey } from '../shared/brand';
import { SwitcherService } from './service';
import { currentOs, nodeLockProbe, nodePlatformEnv, nodeStoreFs } from './adapters';
import fs from 'node:fs';
import { applyLaunchAtLogin, launchedHidden, syncLaunchAtLogin } from './autostart';
import { log } from './log';
import { Updater } from './updater';

// A packaged build never runs with remote debugging: that switch would hand control of
// the app (and its ability to launch Claude) to whatever connects to the port.
const BLOCKED_SWITCHES = ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'js-flags'];
if (app.isPackaged && BLOCKED_SWITCHES.some((s) => app.commandLine.hasSwitch(s))) {
  app.exit(1);
}

app.setName(PRODUCT_NAME);
// Must match the installer's appId so taskbar pins and the running window group together.
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

const DEV_URL = app.isPackaged ? undefined : process.env.SWITCHER_DEV_SERVER_URL;
const RENDERER_FILE = path.join(__dirname, '..', '..', 'renderer', 'index.html');
const RESOURCES = app.isPackaged
  ? path.join(process.resourcesPath, 'icons')
  : path.join(__dirname, '..', '..', '..', 'resources', 'icons');

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let service: SwitcherService;
let updater: Updater;

/**
 * Close-to-tray cancels window close unless we are quitting. before-quit does not fire on
 * Windows logoff or shutdown (the window's session-end) or on a macOS/Linux shutdown
 * (powerMonitor's shutdown), so those mark it too, or the cancelled close would hold up the OS.
 */
function markQuitting(): void {
  quitting = true;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(start).catch((err: unknown) => {
    dialog.showErrorBox(`${PRODUCT_NAME} could not start`, err instanceof Error ? err.message : String(err));
    app.exit(1);
  });
}

function start(): void {
  log('start', { version: app.getVersion(), packaged: app.isPackaged, args: process.argv.slice(1) });
  hardenSessions();

  const storeFile = path.join(app.getPath('userData'), 'profiles.json');
  const firstRun = !fs.existsSync(storeFile);
  const store = new ProfileStore(storeFile, nodeStoreFs);
  const platform = nodePlatformEnv();
  service = new SwitcherService({
    store,
    platform,
    lock: nodeLockProbe(),
    profilesRoot: profilesRootFor(platform, app.getPath('userData')),
    version: app.getVersion(),
    trash: (p) => shell.trashItem(p),
    reveal: async (p) => {
      const error = await shell.openPath(p);
      if (error) throw new Error(error);
    },
  });

  log('claude', service.claudeInstall());

  // Reconcile "start with your computer" with the OS (on by default after install),
  // without undoing it if the user switched it off in Task Manager or Login Items.
  try {
    const saved = store.snapshot().settings.launchAtLogin;
    const effective = syncLaunchAtLogin(saved, firstRun);
    if (effective !== saved || firstRun) store.setSettings({ launchAtLogin: effective });
  } catch (err) {
    // Best effort; the setting can be retried from Settings.
    log('startup sync failed', err);
  }

  updater = new Updater(() => service.snapshot().settings.autoUpdate);
  updater.onChange((state) => {
    if (win && !win.isDestroyed()) win.webContents.send('switcher:update-state', state);
    lastTrayKey = '';
    refreshTray();
  });

  registerIpc();
  buildAppMenu();
  createTray();
  updater.start();
  // Started by the OS at login: live in the tray until the user asks for the window.
  if (!(launchedHidden() && tray)) createWindow();

  // Keep the tray's running indicators fresh without the window open.
  setInterval(refreshTray, 4000).unref();

  app.on('activate', () => showWindow());
  app.on('before-quit', markQuitting);
  powerMonitor.on('shutdown', markQuitting);
  app.on('window-all-closed', () => {
    // Without a tray icon there would be no way back to a hidden app, so quit instead.
    if (!tray || !service.snapshot().settings.closeToTray) app.quit();
  });
}

function hardenSessions(): void {
  // The app needs no camera, mic, notifications or any other web permission.
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => {
      if (!isTrustedUrl(url)) event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
}

/** Normalised file path for comparisons (Windows paths are case-insensitive). */
function comparablePath(p: string): string {
  const n = path.normalize(p);
  return process.platform === 'win32' ? n.toLowerCase() : n;
}
const RENDERER_PATH = comparablePath(RENDERER_FILE);

/**
 * Only our own page may navigate or talk to the main process. File URLs are compared
 * as decoded paths, so install folders with apostrophes, spaces or non-ASCII names
 * (percent-encoded differently by Chromium and Node) still match.
 */
function isTrustedUrl(url: string): boolean {
  try {
    const target = new URL(url);
    if (DEV_URL) return target.origin === new URL(DEV_URL).origin;
    if (target.protocol !== 'file:') return false;
    target.hash = '';
    target.search = '';
    return comparablePath(fileURLToPath(target)) === RENDERER_PATH;
  } catch {
    return false;
  }
}

function assertTrusted(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? '';
  if (!win || event.sender.id !== win.webContents.id || !isTrustedUrl(url)) {
    throw new Error('Blocked IPC from an untrusted frame.');
  }
}

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, async (event, ...args: unknown[]) => {
    assertTrusted(event);
    const result = await fn(...(args as A));
    refreshTray();
    return result;
  });
}

function registerIpc(): void {
  handle('switcher:snapshot', () => service.snapshot());
  handle('switcher:open', (id: unknown) => service.open(id));
  handle('switcher:create', (input: unknown) => service.create(input));
  handle('switcher:update', (input: unknown) => service.update(input));
  handle('switcher:remove', (id: unknown) => service.remove(id));
  handle('switcher:reveal', (id: unknown) => service.reveal(id));
  handle('switcher:reset-claude-path', () => service.setClaudePath(null));
  handle('switcher:set-close-to-tray', (value: unknown) => service.setCloseToTray(value));
  handle('switcher:set-launch-at-login', (value: unknown) => service.setLaunchAtLogin(value, applyLaunchAtLogin));
  handle('switcher:set-auto-update', (value: unknown) => service.setAutoUpdate(value));
  handle('switcher:update-state', () => updater.current);
  handle('switcher:check-updates', () => updater.check());
  handle('switcher:install-update', () => updater.install());
  handle('switcher:open-link', async (key: unknown) => {
    // Only the fixed credit links; the renderer sends a key, never an address.
    if (typeof key !== 'string' || !Object.hasOwn(LINKS, key)) return { ok: false as const, error: 'Unknown link.' };
    await shell.openExternal(LINKS[key as LinkKey]);
    return { ok: true as const, value: undefined };
  });
  handle('switcher:choose-claude-path', async () => {
    const os = currentOs();
    const options: Electron.OpenDialogOptions = {
      title: 'Locate the Claude desktop app',
      properties: ['openFile'],
      filters:
        os === 'win32'
          ? [{ name: 'Applications', extensions: ['exe'] }]
          : os === 'darwin'
            ? [{ name: 'Applications', extensions: ['app'] }]
            : [],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const picked = result.filePaths[0];
    if (result.canceled || !picked) return { ok: false as const, error: 'cancelled' };
    return service.setClaudePath(os === 'darwin' ? macExecutable(picked) : picked);
  });
}

/** Turn "/Applications/Claude.app" into the binary inside the bundle, per its Info.plist. */
function macExecutable(picked: string): string {
  if (!picked.endsWith('.app')) return picked;
  let name = path.basename(picked, '.app');
  try {
    const plist = fs.readFileSync(path.join(picked, 'Contents', 'Info.plist'), 'utf8');
    const match = /<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/.exec(plist);
    if (match?.[1]) name = match[1];
  } catch {
    /* binary plist or unreadable: fall back to the bundle name */
  }
  return path.join(picked, 'Contents', 'MacOS', name);
}

function windowIcon(): Electron.NativeImage {
  return nativeImage.createFromPath(path.join(RESOURCES, 'app.png'));
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 420,
    height: 640,
    minWidth: 340,
    minHeight: 480,
    show: false,
    title: PRODUCT_NAME,
    icon: windowIcon(),
    // Matches --bg in styles.css so the window never flashes a different color while loading.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#262624' : '#F5F4EE',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  win.once('ready-to-show', () => win?.show());
  // Windows only: logoff, restart or shutdown. Lets the 'close' handler below stand aside.
  win.on('session-end', markQuitting);
  win.on('close', (event) => {
    if (!quitting && service.snapshot().settings.closeToTray && tray) {
      event.preventDefault();
      win?.hide();
    }
  });
  win.on('closed', () => {
    win = null;
  });

  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(RENDERER_FILE);
}

function showWindow(): void {
  if (!win) createWindow();
  else {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
}

function buildAppMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]),
  );
}

function createTray(): void {
  const file = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
  const image = nativeImage.createFromPath(path.join(RESOURCES, file));
  if (process.platform === 'darwin') image.setTemplateImage(true);
  try {
    tray = new Tray(image);
  } catch {
    tray = null; // Some Linux desktops have no tray; the window still works.
    return;
  }
  tray.setToolTip(PRODUCT_NAME);
  tray.on('click', () => showWindow());
  refreshTray();
}

let lastTrayKey = '';

function refreshTray(): void {
  if (!tray) return;
  const snap = service.snapshot();
  const update = updater.current;
  const key = JSON.stringify([snap.profiles.map((p) => [p.id, p.name, p.running]), update.status]);
  if (key === lastTrayKey) return;
  lastTrayKey = key;

  // "&" marks a keyboard mnemonic in Windows/Linux menus, so "R&D" must be written "R&&D".
  const menuText = (s: string) => (process.platform === 'darwin' ? s : s.replace(/&/g, '&&'));
  const accounts: MenuItemConstructorOptions[] = snap.profiles.map((p) => ({
    label: menuText(p.running ? `${p.name}   (open)` : p.name),
    click: () => {
      service
        .open(p.id)
        .then((r) => {
          if (!r.ok) dialog.showErrorBox(SHORT_NAME, r.error);
        })
        .catch((err: unknown) => dialog.showErrorBox(SHORT_NAME, err instanceof Error ? err.message : String(err)));
    },
  }));

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Switch to', enabled: false },
      ...accounts,
      { type: 'separator' },
      ...(update.status === 'ready' || (update.status === 'available' && update.manual)
        ? [
            {
              label: update.status === 'ready' ? `Restart to update to ${update.version}` : `Download version ${update.version}`,
              click: () => void updater.install(),
            },
          ]
        : []),
      { label: `Open ${SHORT_NAME}`, click: () => showWindow() },
      { label: `Quit ${SHORT_NAME}`, click: () => app.quit() },
    ]),
  );
}
