// Renders the macOS DMG window background (build/dmg-background.png and @2x) with Electron.
// Run: npx electron scripts/render-dmg.cjs
// The release workflow joins both into build/dmg-background.tiff (tiffutil) on the Mac runner,
// so Finder shows the sharp version on Retina screens.
//
// Layout matches `dmg.contents` in electron-builder.config.cjs: a 660x440 window with the app
// icon centred at (170, 190) and the Applications link at (490, 190).
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const W = 660;
const H = 440;
const font = fs
  .readFileSync(path.join(root, 'node_modules', '@fontsource-variable', 'geist', 'files', 'geist-latin-wght-normal.woff2'))
  .toString('base64');

const html = `<html><head><meta charset="utf-8"><style>
  @font-face { font-family: G; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
  body { background: #F5F4EE; font-family: G, sans-serif; color: #1F1E1D; position: relative; }
  .title { position: absolute; top: 34px; left: 0; right: 0; text-align: center; font-size: 19px; font-weight: 650; letter-spacing: -0.01em; }
  .title span { color: #C96442; }
  .arrow { position: absolute; top: 172px; left: 262px; width: 136px; height: 36px; }
  .guide { position: absolute; left: 40px; right: 40px; bottom: 58px; padding: 14px 18px; border: 1px solid #E6E3D9; border-left: 3px solid #D97757; background: #FBFAF7; border-radius: 8px; font-size: 12.5px; line-height: 1.45; color: #3D3C39; }
  .guide b { color: #1F1E1D; font-weight: 650; }
  .credit { position: absolute; left: 0; right: 0; bottom: 22px; text-align: center; font-size: 11.5px; color: #73726C; }
  .credit b { color: #1F1E1D; font-weight: 600; }
</style></head><body>
  <div class="title">Drag <span>Account Switcher for Claude</span> into Applications</div>
  <svg class="arrow" viewBox="0 0 136 36" fill="none" stroke="#D97757" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 18 H124"/><path d="M110 6 L126 18 L110 30"/>
  </svg>
  <div class="guide"><b>The first time you open it,</b> macOS says it can't verify the app (it isn't notarized yet). Click <b>Done</b>, open <b>System Settings › Privacy &amp; Security</b>, click <b>Open Anyway</b> and confirm. After that it opens normally.</div>
  <div class="credit">Made by <b>Nazrul Huda Sakib</b> · <b>Sakib's Sphere</b> · Free and open source</div>
</body></html>`;

app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    const out = path.join(root, 'build');
    fs.mkdirSync(out, { recursive: true });
    for (const [name, scale] of [['dmg-background.png', 1], ['dmg-background@2x.png', 2]]) {
      const win = new BrowserWindow({
        width: W,
        height: H,
        show: false,
        frame: false,
        useContentSize: true,
        webPreferences: { offscreen: true, zoomFactor: 1, deviceScaleFactor: scale },
      });
      win.webContents.setZoomFactor(scale);
      win.setContentSize(W * scale, H * scale);
      await win.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html, 'utf8').toString('base64')}`);
      win.webContents.setZoomFactor(scale);
      await new Promise((r) => setTimeout(r, 700));
      const shot = (await win.webContents.capturePage()).resize({ width: W * scale, height: H * scale, quality: 'best' });
      fs.writeFileSync(path.join(out, name), shot.toPNG());
      console.log(`wrote build/${name} (${shot.getSize().width}x${shot.getSize().height})`);
      win.destroy();
    }
    app.quit();
  })
  .catch((err) => {
    console.error(err);
    app.exit(1);
  });
