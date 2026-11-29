import type { ActionResult, AppSnapshot, SwitcherApi, Profile, UpdateState } from '../shared/types';
import { LINKS } from '../shared/brand';

declare global {
  interface Window {
    switcher?: SwitcherApi;
  }
}

/**
 * Browser-only stand-in used by `npm run dev:web` so the UI can be designed and
 * checked without Electron. It is tree-shaken out of production builds.
 */
function createDevBridge(): SwitcherApi {
  const now = new Date().toISOString();
  const state: AppSnapshot = {
    profiles: [
      { id: 'default', name: 'Main', color: 'terracotta', icon: 'initials', kind: 'default', createdAt: now, lastOpenedAt: null, running: false },
    ],
    claude: { found: true, path: 'claude-desktop (browser preview)', source: 'auto' },
    settings: { claudePath: null, closeToTray: true, launchAtLogin: true, autoUpdate: true },
    platform: 'other',
    version: 'dev',
  };
  const find = (id: string) => state.profiles.find((p) => p.id === id);
  const delay = () => new Promise((r) => setTimeout(r, 120));

  return {
    async getSnapshot() {
      return structuredClone(state);
    },
    async openProfile(id) {
      await delay();
      const p = find(id);
      if (!p) return { ok: false, error: 'That account no longer exists.' };
      p.running = true;
      p.lastOpenedAt = new Date().toISOString();
      return { ok: true, value: undefined };
    },
    async createProfile({ name, color, icon }) {
      await delay();
      if (!name.trim()) return { ok: false, error: 'Give the account a name.' };
      if (state.profiles.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())) {
        return { ok: false, error: `You already have an account called "${name.trim()}".` };
      }
      const profile: Profile = {
        id: crypto.randomUUID(),
        name: name.trim(),
        color,
        icon,
        kind: 'managed',
        createdAt: new Date().toISOString(),
        lastOpenedAt: null,
      };
      state.profiles.push({ ...profile, running: false });
      return { ok: true, value: profile };
    },
    async updateProfile({ id, name, color, icon }) {
      const p = find(id);
      if (!p) return { ok: false, error: 'That account no longer exists.' };
      if (name !== undefined) p.name = name.trim();
      if (color !== undefined) p.color = color;
      if (icon !== undefined) p.icon = icon;
      return { ok: true, value: p };
    },
    async removeProfile(id) {
      const p = find(id);
      if (p?.running) return { ok: false, error: `Quit the "${p.name}" Claude window first.` };
      state.profiles = state.profiles.filter((x) => x.id !== id);
      return { ok: true, value: undefined };
    },
    async revealProfile() {
      return { ok: false, error: 'Folders open only in the desktop app.' };
    },
    async chooseClaudePath() {
      return { ok: false, error: 'cancelled' };
    },
    async resetClaudePath() {
      return { ok: true, value: state.claude };
    },
    async setCloseToTray(value) {
      state.settings.closeToTray = value;
      return { ok: true, value: undefined };
    },
    async setLaunchAtLogin(value) {
      state.settings.launchAtLogin = value;
      return { ok: true, value: undefined };
    },
    async setAutoUpdate(value) {
      state.settings.autoUpdate = value;
      return { ok: true, value: undefined };
    },
    async getUpdateState() {
      return update;
    },
    async checkForUpdates() {
      await delay();
      update = { status: 'up-to-date', checkedAt: new Date().toISOString() };
      return update;
    },
    async installUpdate() {
      return { ok: false, error: 'Updates install only in the desktop app.' };
    },
    onUpdateState() {
      return () => {};
    },
    async openLink(key) {
      // Browser preview: open the same fixed address in a new tab.
      window.open(LINKS[key], '_blank', 'noopener');
      return { ok: true, value: undefined };
    },
  };
}

let update: UpdateState = { status: 'idle' };

/**
 * Turn a rejected IPC call into a normal error result, so no button can be left
 * spinning or silently broken if the main process throws.
 */
function guarded(api: SwitcherApi): SwitcherApi {
  const wrap =
    <A extends unknown[], T>(fn: (...args: A) => Promise<ActionResult<T>>) =>
    async (...args: A): Promise<ActionResult<T>> => {
      try {
        return await fn(...args);
      } catch (err) {
        const text = err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : '';
        return { ok: false, error: text || 'Something went wrong. Please try again.' };
      }
    };
  return {
    getSnapshot: () => api.getSnapshot(),
    openProfile: wrap(api.openProfile),
    createProfile: wrap(api.createProfile),
    updateProfile: wrap(api.updateProfile),
    removeProfile: wrap(api.removeProfile),
    revealProfile: wrap(api.revealProfile),
    chooseClaudePath: wrap(api.chooseClaudePath),
    resetClaudePath: wrap(api.resetClaudePath),
    setCloseToTray: wrap(api.setCloseToTray),
    setLaunchAtLogin: wrap(api.setLaunchAtLogin),
    setAutoUpdate: wrap(api.setAutoUpdate),
    getUpdateState: () => api.getUpdateState().catch((): UpdateState => ({ status: 'unsupported' })),
    checkForUpdates: () =>
      api.checkForUpdates().catch((): UpdateState => ({ status: 'error', message: 'The update check failed. Try again later.' })),
    installUpdate: wrap(api.installUpdate),
    onUpdateState: (listener) => api.onUpdateState(listener),
    openLink: wrap(api.openLink),
  };
}

let cached: SwitcherApi | null | undefined;

/** One stable bridge for the life of the page, so hooks that depend on it never re-run. */
export function getBridge(): SwitcherApi | null {
  if (cached === undefined) {
    const raw = window.switcher ?? (import.meta.env.DEV ? createDevBridge() : null);
    cached = raw ? guarded(raw) : null;
  }
  return cached;
}
