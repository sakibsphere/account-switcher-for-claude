import { describe, expect, it } from 'vitest';
import { MAX_PROFILES, ProfileStore, sanitizeStore, type StoreFs } from '../src/core/store';

const FILE = '/data/profiles.json';
const NOW = new Date('2026-11-29T10:00:00.000Z');

function memoryFs(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const fs: StoreFs = {
    readFile: (p) => files.get(p) ?? null,
    writeFileAtomic: (p, d) => void files.set(p, d),
    rename: (a, b) => {
      const v = files.get(a);
      if (v === undefined) throw new Error('ENOENT');
      files.set(b, v);
      files.delete(a);
    },
  };
  return { fs, files };
}

let n = 0;
const ids = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

describe('ProfileStore', () => {
  it('starts with only the default profile', () => {
    const { fs } = memoryFs();
    const store = new ProfileStore(FILE, fs, () => NOW, ids);
    const snap = store.snapshot();
    expect(snap.profiles).toHaveLength(1);
    expect(snap.profiles[0]).toMatchObject({ id: 'default', kind: 'default', name: 'Main' });
    expect(snap.settings).toEqual({ claudePath: null, closeToTray: true, launchAtLogin: true, autoUpdate: true });
  });

  it('creates, renames, recolors and removes accounts and persists each change', () => {
    const { fs, files } = memoryFs();
    const store = new ProfileStore(FILE, fs, () => NOW, ids);
    const work = store.create('  Work ', 'clay');
    expect(work).toMatchObject({ name: 'Work', color: 'clay', kind: 'managed' });

    store.update(work.id, { name: 'Agency', color: 'sage' });
    const reloaded = new ProfileStore(FILE, fs, () => NOW, ids);
    expect(reloaded.get(work.id)).toMatchObject({ name: 'Agency', color: 'sage' });

    reloaded.remove(work.id);
    expect(JSON.parse(files.get(FILE)!).profiles).toHaveLength(1);
  });

  it('rejects duplicate names, ignoring case, but allows renaming to the same name', () => {
    const store = new ProfileStore(FILE, memoryFs().fs, () => NOW, ids);
    const work = store.create('Work', 'clay');
    expect(() => store.create('work', 'sage')).toThrow(/already have/);
    expect(() => store.create('MAIN', 'sage')).toThrow(/already have/);
    expect(store.update(work.id, { name: 'WORK' }).name).toBe('WORK');
    const other = store.create('Other', 'slate');
    expect(() => store.update(other.id, { name: 'work' })).toThrow(/already have/);
  });

  it('stores and updates the profile icon, rejecting unknown icons', () => {
    const store = new ProfileStore(FILE, memoryFs().fs, () => NOW, ids);
    const work = store.create('Work', 'clay', 'briefcase');
    expect(work.icon).toBe('briefcase');
    expect(store.update(work.id, { icon: 'rocket' }).icon).toBe('rocket');
    expect(store.update('default', { icon: 'house', name: 'Home' })).toMatchObject({ icon: 'house', name: 'Home' });
    // @ts-expect-error runtime guard for untrusted input
    expect(() => store.create('Bad', 'clay', 'skull')).toThrow(/icon/);
    expect(new ProfileStore(FILE, memoryFs().fs, () => NOW, ids).create('Plain', 'sky').icon).toBe('initials');
  });

  it('refuses to remove the default profile', () => {
    const store = new ProfileStore(FILE, memoryFs().fs, () => NOW, ids);
    expect(() => store.remove('default')).toThrow(/can't be removed/);
  });

  it('rejects invalid names and colors', () => {
    const store = new ProfileStore(FILE, memoryFs().fs, () => NOW, ids);
    expect(() => store.create('', 'clay')).toThrow();
    // @ts-expect-error runtime guard for untrusted input
    expect(() => store.create('Work', 'neon')).toThrow(/color/);
  });

  it('caps the number of accounts', () => {
    const store = new ProfileStore(FILE, memoryFs().fs, () => NOW, ids);
    for (let i = 1; i < MAX_PROFILES; i++) store.create(`Account ${i}`, 'slate');
    expect(store.snapshot().profiles).toHaveLength(MAX_PROFILES);
    expect(() => store.create('One more', 'slate')).toThrow(/up to/);
  });

  it('records when an account was last opened', () => {
    const store = new ProfileStore(FILE, memoryFs().fs, () => NOW, ids);
    store.markOpened('default');
    expect(store.get('default')?.lastOpenedAt).toBe(NOW.toISOString());
  });

  it('keeps a corrupt file aside and starts fresh', () => {
    const { fs, files } = memoryFs({ [FILE]: '{ not json' });
    const store = new ProfileStore(FILE, fs, () => NOW, ids);
    expect(store.snapshot().profiles).toHaveLength(1);
    expect([...files.keys()].some((k) => k.startsWith(`${FILE}.corrupt-`))).toBe(true);
  });
});

describe('ProfileStore failure safety', () => {
  it('leaves memory unchanged when a save fails', () => {
    const { fs } = memoryFs();
    let failWrites = false;
    const flaky: StoreFs = { ...fs, writeFileAtomic: (p, d) => (failWrites ? (() => { throw new Error('EPERM'); })() : fs.writeFileAtomic(p, d)) };
    const store = new ProfileStore(FILE, flaky, () => NOW, ids);
    const work = store.create('Work', 'clay');
    failWrites = true;
    expect(() => store.create('Other', 'sage')).toThrow('EPERM');
    expect(() => store.update(work.id, { name: 'Renamed' })).toThrow('EPERM');
    expect(() => store.remove(work.id)).toThrow('EPERM');
    expect(store.snapshot().profiles.map((p) => p.name)).toEqual(['Main', 'Work']);
  });

  it('backs up the original file before dropping anything it cannot load', () => {
    const original = JSON.stringify({ profiles: [{ id: 'default', name: 'Main' }, { id: 'nope', name: 'Bad id' }] });
    const { fs, files } = memoryFs({ [FILE]: original });
    new ProfileStore(FILE, fs, () => NOW, ids);
    const backup = [...files.keys()].find((k) => k.startsWith(`${FILE}.backup-`));
    expect(backup && files.get(backup)).toBe(original);
  });

  it('repairs long and duplicate names instead of dropping accounts', () => {
    const data = sanitizeStore(
      {
        profiles: [
          { id: '00000000-0000-4000-8000-000000000001', name: 'x'.repeat(60) },
          { id: '00000000-0000-4000-8000-000000000002', name: 'Work' },
          { id: '00000000-0000-4000-8000-000000000003', name: 'work' },
        ],
      },
      NOW.toISOString(),
    );
    expect(data.profiles.map((p) => p.name)).toEqual(['Main', 'x'.repeat(40), 'Work', 'work 2']);
  });

  it('ignores a relative Claude path', () => {
    expect(sanitizeStore({ settings: { claudePath: 'claude.exe' } }, NOW.toISOString()).settings.claudePath).toBeNull();
    expect(sanitizeStore({ settings: { claudePath: 'C:\\Apps\\Claude.exe' } }, NOW.toISOString()).settings.claudePath).toBe('C:\\Apps\\Claude.exe');
  });
});

describe('sanitizeStore', () => {
  it('drops entries with unsafe ids, duplicates and bad fields', () => {
    const data = sanitizeStore(
      {
        profiles: [
          { id: '../escape', name: 'Bad', color: 'clay' },
          { id: '00000000-0000-4000-8000-000000000001', name: 'Ok', color: 'neon', createdAt: 'nope' },
          { id: '00000000-0000-4000-8000-000000000001', name: 'Duplicate', color: 'clay' },
          'garbage',
        ],
        settings: { claudePath: 5, closeToTray: false, extra: true },
      },
      NOW.toISOString(),
    );
    expect(data.profiles.map((p) => p.id)).toEqual(['default', '00000000-0000-4000-8000-000000000001']);
    expect(data.profiles[1]).toMatchObject({ color: 'terracotta', icon: 'initials', createdAt: NOW.toISOString() });
    expect(data.settings).toEqual({ claudePath: null, closeToTray: false, launchAtLogin: true, autoUpdate: true });
  });
});
