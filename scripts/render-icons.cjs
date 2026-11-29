// Renders the app and tray icons from resources/logo.svg with Electron's own renderer.
// Run: npx electron scripts/render-icons.cjs
// The tray versions drop the person and thicken the arrows so they read at 16 px.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'resources', 'icons');
const full = fs.readFileSync(path.join(root, 'resources', 'logo.svg'), 'utf8');

const arrowsOnly = (fill, tile) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  ${tile ? '<rect x="4" y="4" width="92" height="92" rx="23" fill="#D97757"/>' : ''}
  <g fill="none" stroke="${fill}" stroke-width="10" stroke-linecap="round">
    <path d="M22 45 A28 28 0 0 1 70.5 31.5"/><path d="M78 55 A28 28 0 0 1 29.5 68.5"/>
  </g>
  <g fill="${fill}" stroke="${fill}" stroke-width="3" stroke-linejoin="round">
    <path d="M78.8 41.6 L62.2 37.9 L81.3 26.6 Z"/><path d="M21.2 58.4 L37.8 62.1 L18.7 73.4 Z"/>
  </g>
</svg>`;

const jobs = [
  ['app.png', 512, full],
  ['tray.png', 32, arrowsOnly('#FAF9F5', true)],
  // macOS menu bar: black on transparent; the system tints it for light and dark bars.
  ['trayTemplate.png', 22, arrowsOnly('#000000', false)],
  ['trayTemplate@2x.png', 44, arrowsOnly('#000000', false)],
];

// Everything renders at 512 px and is scaled down with high-quality resampling.
const CANVAS = 512;

// Installer sidebar (welcome/finish pages): NSIS wants a 164x314, 24-bit BMP.
const fontB64 = fs
  .readFileSync(path.join(root, 'node_modules', '@fontsource-variable', 'geist', 'files', 'geist-latin-wght-normal.woff2'))
  .toString('base64');
const cleanLogo = full.replace(/<!--[\s\S]*?-->/g, '');
const sidebarHtml = `<html><head><style>
  @font-face { font-family: G; src: url(data:font/woff2;base64,${fontB64}) format('woff2'); font-weight: 100 900; }
  html, body { margin: 0; width: 328px; height: 628px; overflow: hidden; }
  body { background: #F5F4EE; font-family: G, sans-serif; color: #1F1E1D; display: flex; flex-direction: column; }
  .top { background: #D97757; height: 300px; display: grid; place-items: center; }
  .top img { width: 168px; height: 168px; }
  .text { padding: 36px 30px 0; }
  h1 { margin: 0; font-size: 34px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; }
  p { margin: 8px 0 0; font-size: 22px; color: #73726C; }
  .foot { margin-top: auto; padding: 0 30px 30px; font-size: 17px; color: #73726C; line-height: 1.35; }
  .by { margin: 0 0 14px; font-size: 18px; line-height: 1.35; color: #3D3C39; }
  .by b { color: #1F1E1D; font-weight: 650; }
</style></head><body>
  <div class="top"><img src="data:image/svg+xml;base64,${Buffer.from(cleanLogo).toString('base64')}"></div>
  <div class="text"><h1>Account Switcher</h1><p>for Claude</p></div>
  <div class="foot"><p class="by">Made by<br><b>Nazrul Huda Sakib</b><br>Sakib's Sphere</p>Open source, unofficial.<br>Not affiliated with Anthropic.</div>
</body></html>`;

/** 24-bit bottom-up BMP from a NativeImage (toBitmap gives BGRA on Windows). */
function toBmp24(image) {
  const { width, height } = image.getSize();
  const bgra = image.toBitmap();
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const data = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = (height - 1 - y) * rowSize + x * 3;
      data[dst] = bgra[src];
      data[dst + 1] = bgra[src + 1];
      data[dst + 2] = bgra[src + 2];
    }
  }
  const header = Buffer.alloc(54);
  header.write('BM', 0);
  header.writeUInt32LE(54 + data.length, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  header.writeUInt32LE(data.length, 34);
  return Buffer.concat([header, data]);
}

app.disableHardwareAcceleration();
// Keep running between windows; the script quits by itself when done.
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    fs.mkdirSync(out, { recursive: true });
    const win = new BrowserWindow({
      width: CANVAS,
      height: CANVAS,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      webPreferences: { offscreen: true },
    });
    for (const [name, size, svg] of jobs) {
      const img = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
      const html = `<html><body style="margin:0;background:transparent;overflow:hidden"><img src="${img}" width="${CANVAS}" height="${CANVAS}" style="display:block"></body></html>`;
      await win.loadURL(`data:text/html;base64,${Buffer.from(html).toString('base64')}`);
      await new Promise((r) => setTimeout(r, 400));
      const shot = await win.webContents.capturePage();
      fs.writeFileSync(path.join(out, name), shot.resize({ width: size, height: size, quality: 'best' }).toPNG());
      console.log(`wrote resources/icons/${name}`);
    }
    win.destroy();

    const side = new BrowserWindow({ width: 328, height: 628, show: false, frame: false, webPreferences: { offscreen: true } });
    await side.loadURL(`data:text/html;base64,${Buffer.from(sidebarHtml).toString('base64')}`);
    await new Promise((r) => setTimeout(r, 600));
    const sideShot = (await side.webContents.capturePage()).resize({ width: 164, height: 314, quality: 'best' });
    const bmp = toBmp24(sideShot);
    fs.mkdirSync(path.join(root, 'build'), { recursive: true });
    fs.writeFileSync(path.join(root, 'build', 'installerSidebar.bmp'), bmp);
    fs.writeFileSync(path.join(root, 'build', 'uninstallerSidebar.bmp'), bmp);
    fs.writeFileSync(path.join(root, 'build', 'installer-sidebar-preview.png'), sideShot.toPNG());
    console.log('wrote build/installerSidebar.bmp and build/uninstallerSidebar.bmp');
    side.destroy();
    app.quit();
  })
  .catch((err) => {
    console.error(err);
    app.exit(1);
  });
