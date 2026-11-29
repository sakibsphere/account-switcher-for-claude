import { randomUUID } from 'node:crypto';
import type { Profile, ProfileColor, ProfileIcon, Settings, StoreData } from '../shared/types';
import {
  DEFAULT_PROFILE_ID,
  NAME_MAX_LENGTH,
  isAbsolutePath,
  isIsoDate,
  isManagedProfileId,
  isProfileColor,
  isProfileIcon,
  nameKey,
  normalizeName,
} from './validate';

export const MAX_PROFILES = 24;

/** Minimal file-system surface so the store can be unit tested without touching disk. */
export interface StoreFs {
  readFile(path: string): string | null;
  writeFileAtomic(path: string, data: string): void;
  rename(from: string, to: string): void;
}

const DEFAULT_SETTINGS: Settings = { claudePath: null, closeToTray: true, launchAtLogin: true, autoUpdate: true };

function defaultProfile(now: string): Profile {
  return {
    id: DEFAULT_PROFILE_ID,
    name: 'Main',
    color: 'terracotta',
    icon: 'initials',
    kind: 'default',
    createdAt: now,
    lastOpenedAt: null,
  };
}

export function emptyStore(now: string): StoreData {
  return { version: 1, profiles: [defaultProfile(now)], settings: { ...DEFAULT_SETTINGS } };
}

/** Repair a stored name instead of discarding the account: trim and shorten if needed. */
function repairName(value: unknown): string | null {
  const first = normalizeName(value);
  if (first.ok) return first.name;
  if (typeof value !== 'string') return null;
  const cut = normalizeName([...value.trim()].slice(0, NAME_MAX_LENGTH).join(''));
  return cut.ok ? cut.name : null;
}

/**
 * Rebuild a store from untrusted JSON. Entries that cannot be trusted (bad ids,
 * duplicates, unusable names, over the limit) are left out and counted in `dropped`
 * so the caller can keep a backup of the original file.
 */
export function sanitizeWithReport(raw: unknown, now: string): { data: StoreData; dropped: number } {
  const base = emptyStore(now);
  if (typeof raw !== 'object' || raw === null) return { data: base, dropped: 0 };
  const input = raw as Record<string, unknown>;

  const profiles: Profile[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const list = Array.isArray(input.profiles) ? input.profiles : [];
  let dropped = 0;

  for (const item of list) {
    if (typeof item !== 'object' || item === null) {
      dropped++;
      continue;
    }
    const p = item as Record<string, unknown>;
    const isDefault = p.id === DEFAULT_PROFILE_ID;
    const name = repairName(p.name);
    if ((!isDefault && !isManagedProfileId(p.id)) || seenIds.has(p.id as string) || name === null || profiles.length >= MAX_PROFILES) {
      dropped++;
      continue;
    }
    // Two accounts with the same name: keep both, but make the later one distinct.
    let unique = name;
    for (let n = 2; seenNames.has(nameKey(unique)); n++) unique = `${[...name].slice(0, NAME_MAX_LENGTH - 3).join('')} ${n}`;
    seenIds.add(p.id as string);
    seenNames.add(nameKey(unique));
    profiles.push({
      id: p.id as string,
      name: unique,
      color: isProfileColor(p.color) ? p.color : 'terracotta',
      icon: isProfileIcon(p.icon) ? p.icon : 'initials',
      kind: isDefault ? 'default' : 'managed',
      createdAt: isIsoDate(p.createdAt) ? p.createdAt : now,
      lastOpenedAt: isIsoDate(p.lastOpenedAt) ? p.lastOpenedAt : null,
    });
  }

  if (!seenIds.has(DEFAULT_PROFILE_ID)) profiles.unshift(defaultProfile(now));

  const s = (typeof input.settings === 'object' && input.settings !== null ? input.settings : {}) as Record<string, unknown>;
  const settings: Settings = {
    claudePath: isAbsolutePath(s.claudePath) ? s.claudePath : null,
    closeToTray: typeof s.closeToTray === 'boolean' ? s.closeToTray : DEFAULT_SETTINGS.closeToTray,
    launchAtLogin: typeof s.launchAtLogin === 'boolean' ? s.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin,
    autoUpdate: typeof s.autoUpdate === 'boolean' ? s.autoUpdate : DEFAULT_SETTINGS.autoUpdate,
  };

  return { data: { version: 1, profiles, settings }, dropped };
}

export function sanitizeStore(raw: unknown, now: string): StoreData {
  return sanitizeWithReport(raw, now).data;
}

export class ProfileStore {
  private data: StoreData;

  constructor(
    private readonly file: string,
    private readonly fs: StoreFs,
    private readonly clock: () => Date = () => new Date(),
    private readonly makeId: () => string = randomUUID,
  ) {
    this.data = this.load();
  }

  private now(): string {
    return this.clock().toISOString();
  }

  private stamp(): string {
    return this.now().replace(/[:.]/g, '-');
  }

  private load(): StoreData {
    const text = this.fs.readFile(this.file);
    if (text === null) return emptyStore(this.now());
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Keep the unreadable file for the user instead of silently discarding it.
      this.keepAside('corrupt');
      return emptyStore(this.now());
    }
    const { data, dropped } = sanitizeWithReport(parsed, this.now());
    // Something could not be loaded (hand edit, newer version): keep the original before it is overwritten.
    if (dropped > 0) {
      try {
        this.fs.writeFileAtomic(`${this.file}.backup-${this.stamp()}`, text);
      } catch {
        /* best effort */
      }
    }
    return data;
  }

  private keepAside(reason: string): void {
    try {
      this.fs.rename(this.file, `${this.file}.${reason}-${this.stamp()}`);
    } catch {
      /* nothing else we can do; start fresh */
    }
  }

  /**
   * Apply a change to a copy, write it, and only then make it current. If the write
   * fails (disk full, antivirus lock, read-only folder) nothing changes in memory.
   */
  private commit<T>(mutate: (draft: StoreData) => T): T {
    const draft = structuredClone(this.data);
    const result = mutate(draft);
    this.fs.writeFileAtomic(this.file, JSON.stringify(draft, null, 2));
    this.data = draft;
    return result;
  }

  snapshot(): StoreData {
    return structuredClone(this.data);
  }

  /** Names must be unique (ignoring case and width variants) so "switch to Work" is never ambiguous. */
  private assertUniqueName(draft: StoreData, name: string, exceptId?: string): void {
    const key = nameKey(name);
    if (draft.profiles.some((p) => p.id !== exceptId && nameKey(p.name) === key)) {
      throw new Error(`You already have an account called "${name}".`);
    }
  }

  get(id: string): Profile | undefined {
    const found = this.data.profiles.find((p) => p.id === id);
    return found ? { ...found } : undefined;
  }

  create(name: string, color: ProfileColor, icon: ProfileIcon = 'initials'): Profile {
    const check = normalizeName(name);
    if (!check.ok) throw new Error(check.error);
    if (!isProfileColor(color)) throw new Error('Unknown color.');
    if (!isProfileIcon(icon)) throw new Error('Unknown icon.');
    return this.commit((draft) => {
      this.assertUniqueName(draft, check.name);
      if (draft.profiles.length >= MAX_PROFILES) throw new Error(`You can save up to ${MAX_PROFILES} accounts.`);
      const id = this.makeId();
      if (!isManagedProfileId(id)) throw new Error('Could not create a profile id.');
      const profile: Profile = { id, name: check.name, color, icon, kind: 'managed', createdAt: this.now(), lastOpenedAt: null };
      draft.profiles.push(profile);
      return { ...profile };
    });
  }

  update(id: string, patch: { name?: string; color?: ProfileColor; icon?: ProfileIcon }): Profile {
    return this.commit((draft) => {
      const profile = draft.profiles.find((p) => p.id === id);
      if (!profile) throw new Error('That account no longer exists.');
      if (patch.name !== undefined) {
        const check = normalizeName(patch.name);
        if (!check.ok) throw new Error(check.error);
        this.assertUniqueName(draft, check.name, id);
        profile.name = check.name;
      }
      if (patch.color !== undefined) {
        if (!isProfileColor(patch.color)) throw new Error('Unknown color.');
        profile.color = patch.color;
      }
      if (patch.icon !== undefined) {
        if (!isProfileIcon(patch.icon)) throw new Error('Unknown icon.');
        profile.icon = patch.icon;
      }
      return { ...profile };
    });
  }

  remove(id: string): void {
    if (id === DEFAULT_PROFILE_ID) throw new Error("Claude's own profile can't be removed.");
    this.commit((draft) => {
      const before = draft.profiles.length;
      draft.profiles = draft.profiles.filter((p) => p.id !== id);
      if (draft.profiles.length === before) throw new Error('That account no longer exists.');
    });
  }

  markOpened(id: string): void {
    if (!this.data.profiles.some((p) => p.id === id)) return;
    this.commit((draft) => {
      const profile = draft.profiles.find((p) => p.id === id);
      if (profile) profile.lastOpenedAt = this.now();
    });
  }

  setSettings(patch: Partial<Settings>): Settings {
    return this.commit((draft) => {
      draft.settings = { ...draft.settings, ...patch };
      return { ...draft.settings };
    });
  }
}
