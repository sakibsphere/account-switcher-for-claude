/**
 * Account Switcher for Claude: extension for the Claude desktop app (an MCP server over stdio).
 *
 * It lets people switch accounts from inside Claude: "switch to my Work account".
 * Read-only by design: it reads the switcher's account list (names, colors, ids), never
 * writes it, and never touches Claude's own sign-in data. No network access.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { Profile, StoreData } from '../shared/types';
import { sanitizeStore } from '../core/store';
import { matchAccount } from '../core/match';
import {
  childEnv,
  findClaudeExecutable,
  findDefaultDataDir,
  isProfileRunning,
  appDataDir,
  launchCommand,
  profilesRootFor,
} from '../core/platform';
import { nodeLockProbe, nodePlatformEnv } from '../main/adapters';
import { PRODUCT_NAME, SHORT_NAME } from '../shared/brand';

const VERSION = '0.1.0';
/** MCP protocol versions this server speaks, newest first. */
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const platform = nodePlatformEnv();
const lock = nodeLockProbe();
// SWITCHER_DATA_DIR and SWITCHER_PROFILES_DIR exist only for automated tests of this server.
const dataDir = process.env.SWITCHER_DATA_DIR || appDataDir(platform);
const profilesRoot = process.env.SWITCHER_PROFILES_DIR || profilesRootFor(platform, dataDir);

function loadStore(): StoreData {
  let raw: unknown = null;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'profiles.json'), 'utf8'));
  } catch {
    /* switcher not set up yet: only Claude's own profile exists */
  }
  return sanitizeStore(raw, new Date().toISOString());
}

function profileDir(p: Profile): string | null {
  // Ids are validated UUIDs (sanitizeStore drops anything else), so this stays inside profilesRoot.
  return p.kind === 'default' ? null : path.join(profilesRoot, p.id);
}

function running(p: Profile): boolean {
  const dir = profileDir(p) ?? findDefaultDataDir(platform);
  return dir !== null && isProfileRunning(dir, lock);
}

function claudePath(store: StoreData): string | null {
  const custom = store.settings.claudePath;
  if (custom && platform.exists(custom)) return custom;
  return findClaudeExecutable(platform);
}

function launch(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', env: childEnv(process.env) });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

function describeList(store: StoreData): string {
  const lines = store.profiles.map((p, i) => {
    const tags = [p.kind === 'default' ? 'default' : null, running(p) ? 'open now' : null].filter(Boolean);
    return `${i + 1}. ${p.name}${tags.length ? ` (${tags.join(', ')})` : ''}`;
  });
  const hint =
    store.profiles.length === 1 ? `\n\nAdd more accounts in the ${PRODUCT_NAME} app; they will show up here.` : '';
  return `Your saved Claude accounts:\n${lines.join('\n')}${hint}`;
}

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError } : {}) });

async function switchAccount(query: unknown): Promise<ToolResult> {
  if (typeof query !== 'string' || query.trim().length === 0 || query.length > 100) {
    return text('Say which account to switch to, by name or number.', true);
  }
  const store = loadStore();
  const match = matchAccount(query, store.profiles);
  if (match.kind === 'none') {
    return text(`No account matches "${query}".\n\n${describeList(store)}`, true);
  }
  if (match.kind === 'ambiguous') {
    return text(`"${query}" could mean: ${match.candidates.map((c) => c.name).join(', ')}. Which one?`, true);
  }
  const exe = claudePath(store);
  if (!exe) return text(`The Claude desktop app was not found. Set its location in ${SHORT_NAME} > Settings.`, true);

  const profile = match.profile;
  const wasOpen = running(profile);
  const dir = profileDir(profile);
  try {
    if (dir) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const { file, args } = launchCommand(platform.os, exe, dir);
    await launch(file, args);
  } catch (err) {
    return text(`Claude could not be started: ${err instanceof Error ? err.message : String(err)}`, true);
  }
  return text(
    wasOpen
      ? `Switched to "${profile.name}". Its Claude window is coming to the front.`
      : `Opening "${profile.name}" in its own Claude window. If this is its first time, sign in there once.`,
  );
}

const TOOLS = [
  {
    name: 'list_claude_accounts',
    title: 'List Claude accounts',
    description:
      'List the Claude accounts the user saved in Account Switcher for Claude, with which ones are open right now. Use before switching when the user has not named an account.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'switch_claude_account',
    title: 'Switch Claude account',
    description:
      "Open or bring forward the Claude window for one of the user's saved accounts. Use when the user asks to switch account, change account or open another account. Each account runs in its own Claude window.",
    inputSchema: {
      type: 'object',
      properties: {
        account: { type: 'string', description: 'Account name as the user said it (for example "Work"), or its number from the list.' },
      },
      required: ['account'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> };

function send(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

/** A JSON-RPC message we can act on: an object with a string method and a valid id (or none). */
function isRpc(value: unknown): value is Rpc {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const m = value as Record<string, unknown>;
  const idOk = m.id === undefined || m.id === null || typeof m.id === 'string' || typeof m.id === 'number';
  const paramsOk = m.params === undefined || (typeof m.params === 'object' && m.params !== null);
  return typeof m.method === 'string' && idOk && paramsOk;
}

function negotiateVersion(requested: unknown): string {
  return typeof requested === 'string' && PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0]!;
}

async function handle(msg: Rpc): Promise<void> {
  const isRequest = msg.id !== undefined && msg.id !== null;
  // Notifications (no id) never get a response, not even an error.
  const reply = (result: unknown) => isRequest && send({ jsonrpc: '2.0', id: msg.id, result });
  const error = (code: number, message: string) => isRequest && send({ jsonrpc: '2.0', id: msg.id, error: { code, message } });

  switch (msg.method) {
    case 'initialize':
      reply({
        protocolVersion: negotiateVersion(msg.params?.protocolVersion),
        capabilities: { tools: {} },
        serverInfo: { name: 'account-switcher', title: PRODUCT_NAME, version: VERSION },
        instructions:
          'When the user asks to switch or change Claude account, call switch_claude_account. If they do not say which account, call list_claude_accounts and ask.',
      });
      return;
    case 'ping':
      reply({});
      return;
    case 'tools/list':
      reply({ tools: TOOLS });
      return;
    case 'tools/call': {
      if (!isRequest) return;
      const name = msg.params?.name;
      const rawArgs = msg.params?.arguments;
      const args = (typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {}) as Record<string, unknown>;
      if (name === 'list_claude_accounts') reply(text(describeList(loadStore())));
      else if (name === 'switch_claude_account') reply(await switchAccount(args.account));
      else error(-32602, `Unknown tool: ${String(name)}`);
      return;
    }
    default:
      error(-32601, `Method not found: ${msg.method}`);
  }
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!isRpc(parsed)) {
    // Not a usable request (null, array, missing method). Answer only if it carried an id.
    const id = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as { id?: unknown }).id : undefined;
    if (typeof id === 'string' || typeof id === 'number') {
      send({ jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid request' } });
    }
    return;
  }
  const msg = parsed;
  handle(msg).catch((err: unknown) => {
    process.stderr.write(`account switcher extension error: ${String(err)}\n`);
    if (msg.id !== undefined && msg.id !== null) {
      send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error' } });
    }
  });
});
rl.on('close', () => process.exit(0));
