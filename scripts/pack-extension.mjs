// Packs the Claude extension into release/account-switcher-for-claude.mcpb (a zip with a manifest).
// Run after `npm run build:main`. No dependencies: a small zip writer on top of zlib.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve('.');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const compiled = path.join(root, 'dist', 'main');
const out = path.join(root, 'release', 'account-switcher-for-claude.mcpb');

const manifest = {
  manifest_version: '0.3',
  name: 'account-switcher',
  display_name: 'Account Switcher for Claude',
  version: pkg.version,
  description: 'Switch between your Claude accounts from inside Claude.',
  long_description:
    'Ask Claude to "switch to my Work account" and it opens that account in its own Claude window, already signed in. ' +
    'Accounts are the ones you set up in the Account Switcher for Claude app. The extension only reads the list of account names; ' +
    'it never reads, copies or sends your Claude sign-in, and it makes no network requests. Unofficial, not affiliated with Anthropic.',
  author: { name: "Nazrul Huda Sakib (Sakib's Sphere)" },
  license: 'MIT',
  icon: 'icon.png',
  keywords: ['accounts', 'profiles', 'switch account'],
  server: {
    type: 'node',
    entry_point: 'server/extension/server.js',
    mcp_config: { command: 'node', args: ['${__dirname}/server/extension/server.js'] },
  },
  tools: [
    { name: 'list_claude_accounts', description: 'List your saved Claude accounts and which are open.' },
    { name: 'switch_claude_account', description: 'Open or bring forward the Claude window for an account.' },
  ],
  compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18.0.0' } },
};

/** Files that go into the bundle: [path inside zip, contents]. */
const entries = [
  ['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2))],
  ['icon.png', fs.readFileSync(path.join(root, 'resources', 'icons', 'app.png'))],
  ['server/package.json', Buffer.from(JSON.stringify({ type: 'commonjs' }))],
  ['LICENSE', fs.readFileSync(path.join(root, 'LICENSE'))],
];

// The server reports its version to Claude; stamp it from package.json so it never goes stale.
const VERSION_PLACEHOLDER = "const VERSION = '0.0.0-dev';";
function stampVersion(code) {
  const source = code.toString('utf8');
  if (!source.includes(VERSION_PLACEHOLDER)) throw new Error(`server.js has no "${VERSION_PLACEHOLDER}" line to stamp`);
  return Buffer.from(source.replace(VERSION_PLACEHOLDER, `const VERSION = ${JSON.stringify(pkg.version)};`), 'utf8');
}

// Only the modules the server needs: no Electron code, no renderer.
for (const dir of ['extension', 'core', 'shared']) {
  for (const file of fs.readdirSync(path.join(compiled, dir))) {
    if (!file.endsWith('.js')) continue;
    const code = fs.readFileSync(path.join(compiled, dir, file));
    entries.push([`server/${dir}/${file}`, dir === 'extension' && file === 'server.js' ? stampVersion(code) : code]);
  }
}
entries.push(['server/main/adapters.js', fs.readFileSync(path.join(compiled, 'main', 'adapters.js'))]);

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const locals = [];
const centrals = [];
let offset = 0;
for (const [name, data] of entries) {
  const nameBuf = Buffer.from(name, 'utf8');
  const deflated = zlib.deflateRawSync(data, { level: 9 });
  const crc = crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0x0800, 6); // UTF-8 names
  local.writeUInt16LE(8, 8); // deflate
  local.writeUInt32LE(0, 10); // time/date
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(deflated.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  locals.push(local, nameBuf, deflated);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(0, 12);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(deflated.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(offset, 42);
  centrals.push(central, nameBuf);

  offset += local.length + nameBuf.length + deflated.length;
}

const centralSize = centrals.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([...locals, ...centrals, end]));
console.log(`wrote ${path.relative(root, out)} (${entries.length} files)`);
