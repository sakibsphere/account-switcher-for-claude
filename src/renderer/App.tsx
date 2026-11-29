import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowUpCircle, Plus, Settings as SettingsIcon, X } from 'lucide-react';
import { PROFILE_COLORS, type AppSnapshot, type ProfileColor, type ProfileView, type UpdateState } from '../shared/types';
import { AUTHOR_NAME, BRAND_NAME, PRODUCT_NAME } from '../shared/brand';
import { getBridge } from './bridge';
import { AccountRow } from './AccountRow';
import { ProfileEditor, type ProfileDraft } from './ProfileEditor';
import { SettingsView } from './SettingsView';
import { AppMark } from './AppMark';

const POLL_MS = 2000;

type Notice = { kind: 'error' | 'info'; text: string } | null;
type Editing = { mode: 'create' } | { mode: 'edit'; profile: ProfileView } | null;

function errorText(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.';
}

function nextColor(used: ProfileColor[]): ProfileColor {
  return PROFILE_COLORS.find((c) => !used.includes(c)) ?? PROFILE_COLORS[used.length % PROFILE_COLORS.length]!;
}

export function App() {
  const bridge = getBridge();
  const [snap, setSnap] = useState<AppSnapshot | null>(null);
  const [view, setView] = useState<'accounts' | 'settings'>('accounts');
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const noticeTimer = useRef<number | undefined>(undefined);
  const [update, setUpdate] = useState<UpdateState>({ status: 'idle' });

  useEffect(() => {
    if (!bridge) return;
    let live = true;
    void bridge.getUpdateState().then((s) => live && setUpdate(s));
    const off = bridge.onUpdateState((s) => setUpdate(s));
    return () => {
      live = false;
      off();
    };
  }, [bridge]);

  const refresh = useCallback(async () => {
    if (!bridge) return;
    try {
      setSnap(await bridge.getSnapshot());
    } catch {
      /* keep showing the last good state; the next poll retries */
    }
  }, [bridge]);

  const say = useCallback((next: Notice, ttl = 6000) => {
    window.clearTimeout(noticeTimer.current);
    setNotice(next);
    if (next) noticeTimer.current = window.setTimeout(() => setNotice(null), ttl);
  }, []);

  useEffect(() => {
    // Initial load and polling share one async tick so state is never set synchronously in the effect.
    const tick = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, POLL_MS);
    window.addEventListener('focus', tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener('focus', tick);
    };
  }, [refresh]);

  const open = useCallback(
    async (id: string) => {
      if (!bridge || busyId) return;
      setBusyId(id);
      try {
        const result = await bridge.openProfile(id);
        if (!result.ok) say({ kind: 'error', text: result.error });
      } catch (err) {
        say({ kind: 'error', text: errorText(err) });
      } finally {
        setBusyId(null);
        void refresh();
      }
    },
    [bridge, busyId, refresh, say],
  );

  // 1-9 open the matching account, Ctrl/Cmd+N adds one. Only on the plain list:
  // never while typing, in the editor, confirming a removal or using a menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (view !== 'accounts' || !snap || editing || e.repeat || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (target?.closest('form, [role=menu], .confirm')) return;
      if (document.querySelector('.menu, .confirm')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setEditing({ mode: 'create' });
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= 9) {
        const profile = snap.profiles[n - 1];
        if (profile) void open(profile.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, snap, view, editing]);

  if (!bridge) {
    return (
      <main className="shell shell--center">
        <p className="muted">{PRODUCT_NAME} must run inside its desktop app.</p>
      </main>
    );
  }

  if (!snap) {
    return <main className="shell shell--center" aria-busy="true" />;
  }

  const openCount = snap.profiles.filter((p) => p.running).length;

  const saveDraft = async (draft: ProfileDraft): Promise<string | null> => {
    if (editing?.mode === 'edit') {
      const r = await bridge.updateProfile({ id: editing.profile.id, ...draft });
      if (!r.ok) return r.error;
      setEditing(null);
      void refresh();
      return null;
    }
    const created = await bridge.createProfile(draft);
    if (!created.ok) return created.error;
    setEditing(null);
    await refresh();
    const opened = await bridge.openProfile(created.value.id);
    if (opened.ok) {
      say({ kind: 'info', text: `Sign in to "${created.value.name}" in the new Claude window. Next time it opens already signed in.` }, 12000);
    } else {
      say({ kind: 'error', text: opened.error });
    }
    void refresh();
    return null;
  };

  return (
    <main className="shell">
      {view === 'settings' ? (
        <SettingsView
          snap={snap}
          bridge={bridge}
          onBack={() => setView('accounts')}
          onChanged={refresh}
          onError={(text) => say({ kind: 'error', text })}
        />
      ) : (
        <>
          <header className="topbar">
            <div className="brand">
              <AppMark />
              <div className="brand__text">
                <h1>Account Switcher</h1>
                <p>for Claude</p>
              </div>
            </div>
            <button className="icon-btn" onClick={() => setView('settings')} aria-label="Settings" title="Settings">
              <SettingsIcon size={19} strokeWidth={1.75} />
            </button>
          </header>

          {!snap.claude.found && (
            <div className="banner" role="alert">
              <AlertTriangle size={16} strokeWidth={2} aria-hidden />
              <p>
                <strong>Claude desktop wasn&apos;t found.</strong> Install it, or show us where it is.
              </p>
              <button className="text-btn" onClick={() => setView('settings')}>
                Locate
              </button>
            </div>
          )}

          {(update.status === 'ready' || (update.status === 'available' && update.manual)) && (
            <div className="banner banner--update" role="status">
              <ArrowUpCircle size={16} strokeWidth={2} aria-hidden />
              <p>
                <strong>Version {update.version} is {update.status === 'ready' ? 'ready' : 'out'}.</strong>{' '}
                {update.status === 'ready' ? 'It installs when you quit.' : 'Get it from the release page.'}
              </p>
              <button
                className="text-btn"
                onClick={async () => {
                  const r = await bridge.installUpdate();
                  if (!r.ok) say({ kind: 'error', text: r.error });
                }}
              >
                {update.status === 'ready' ? 'Restart' : 'Download'}
              </button>
            </div>
          )}

          <section className="accounts" aria-labelledby="accounts-heading">
            <div className="section-head">
              <h2 id="accounts-heading">Accounts</h2>
              <span className="muted small" aria-live="polite">
                {openCount === 0 ? 'None open' : `${openCount} open`}
              </span>
            </div>

            <ul className="list">
              {snap.profiles.map((profile, index) => (
                <AccountRow
                  key={profile.id}
                  profile={profile}
                  shortcut={index < 9 ? index + 1 : null}
                  busy={busyId === profile.id}
                  onOpen={() => void open(profile.id)}
                  onEdit={() => setEditing({ mode: 'edit', profile })}
                  onReveal={async () => {
                    const r = await bridge.revealProfile(profile.id);
                    if (!r.ok) say({ kind: 'error', text: r.error });
                  }}
                  onRemove={async () => {
                    const r = await bridge.removeProfile(profile.id);
                    if (!r.ok) say({ kind: 'error', text: r.error });
                    else say({ kind: 'info', text: `"${profile.name}" removed. Its folder is in the trash if you need it back.` });
                    void refresh();
                  }}
                />
              ))}
            </ul>

            <button className="add" onClick={() => setEditing({ mode: 'create' })}>
              <span className="add__icon" aria-hidden="true">
                <Plus size={18} strokeWidth={2} />
              </span>
              <span>Add account</span>
              <kbd className="add__kbd">{snap.platform === 'darwin' ? '⌘N' : 'Ctrl+N'}</kbd>
            </button>
          </section>

          <footer className="byline">
            <span>Made by</span>
            <button type="button" className="link" onClick={() => void bridge.openLink('author')}>
              {AUTHOR_NAME}
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" className="link" onClick={() => void bridge.openLink('brand')}>
              {BRAND_NAME}
            </button>
          </footer>
        </>
      )}

      {editing && (
        <ProfileEditor
          mode={editing.mode}
          isDefault={editing.mode === 'edit' && editing.profile.kind === 'default'}
          initial={
            editing.mode === 'edit'
              ? { name: editing.profile.name, icon: editing.profile.icon, color: editing.profile.color }
              : { name: '', icon: 'initials', color: nextColor(snap.profiles.map((p) => p.color)) }
          }
          onCancel={() => setEditing(null)}
          onSave={saveDraft}
        />
      )}

      {notice && (
        <div className={`toast toast--${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          <button className="icon-btn icon-btn--small" onClick={() => say(null)} aria-label="Dismiss">
            <X size={14} strokeWidth={2} />
          </button>
        </div>
      )}
    </main>
  );
}
