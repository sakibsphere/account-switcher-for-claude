import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, CircleAlert } from 'lucide-react';
import type { AppSnapshot, SwitcherApi, UpdateState } from '../shared/types';
import { AUTHOR_NAME, BRAND_NAME, PRODUCT_NAME } from '../shared/brand';
import { AppMark } from './AppMark';

interface Props {
  snap: AppSnapshot;
  bridge: SwitcherApi;
  onBack(): void;
  onChanged(): Promise<void>;
  onError(text: string): void;
}

function updateText(u: UpdateState, current: string): string {
  switch (u.status) {
    case 'unsupported':
      return `Version ${current}. Updates work in the installed app.`;
    case 'checking':
      return 'Checking for updates…';
    case 'up-to-date':
      return `You have the latest version (${current}).`;
    case 'available':
      return `Version ${u.version} is out. Download it from the release page.`;
    case 'downloading':
      return `Downloading version ${u.version}… ${u.percent}%`;
    case 'ready':
      return `Version ${u.version} is ready. It installs when you quit, or restart now.`;
    case 'error':
      return u.message;
    default:
      return `Version ${current}.`;
  }
}

export function SettingsView({ snap, bridge, onBack, onChanged, onError }: Props) {
  const { claude, settings } = snap;
  const [update, setUpdate] = useState<UpdateState>({ status: 'idle' });

  useEffect(() => {
    let live = true;
    void bridge.getUpdateState().then((s) => live && setUpdate(s));
    const off = bridge.onUpdateState((s) => setUpdate(s));
    return () => {
      live = false;
      off();
    };
  }, [bridge]);

  const run = async (action: () => Promise<{ ok: boolean; error?: string }>) => {
    const r = await action();
    if (!r.ok && r.error && r.error !== 'cancelled') onError(r.error);
    await onChanged();
  };

  return (
    <div className="settings">
      <header className="topbar topbar--sub">
        <button className="icon-btn" onClick={onBack} aria-label="Back to accounts" autoFocus>
          <ArrowLeft size={19} strokeWidth={1.75} />
        </button>
        <h1>Settings</h1>
      </header>

      <section className="group">
        <h2 className="group__title">Claude app</h2>
        <div className="claude-status">
          {claude.found ? <CheckCircle2 size={18} className="ok" aria-hidden /> : <CircleAlert size={18} className="warn" aria-hidden />}
          <div>
            <p>
              {claude.found ? (claude.source === 'custom' ? 'Using the location you chose' : 'Found automatically') : 'Not found on this computer'}
            </p>
            {claude.path && (
              <code className="path">
                {claude.path.startsWith('shell:AppsFolder\\')
                  ? `Installed app ${claude.path.slice('shell:AppsFolder\\'.length).split('!')[0]}`
                  : claude.path}
              </code>
            )}
          </div>
        </div>
        <div className="row-actions">
          <button className="btn btn--ghost btn--sm" onClick={() => void run(() => bridge.chooseClaudePath())}>
            Choose location
          </button>
          {claude.source === 'custom' && (
            <button className="btn btn--ghost btn--sm" onClick={() => void run(() => bridge.resetClaudePath())}>
              Detect automatically
            </button>
          )}
        </div>
      </section>

      <section className="group">
        <h2 className="group__title">Behavior</h2>
        <label className="toggle">
          <span>
            <strong>Start with your computer</strong>
            <span className="muted small">Opens quietly in the tray when you sign in.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={settings.launchAtLogin}
            onChange={(e) => void run(() => bridge.setLaunchAtLogin(e.target.checked))}
          />
        </label>
        <label className="toggle">
          <span>
            <strong>Keep running in the tray</strong>
            <span className="muted small">Closing the window keeps the tray menu for quick switching.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={settings.closeToTray}
            onChange={(e) => void run(() => bridge.setCloseToTray(e.target.checked))}
          />
        </label>
      </section>

      <section className="group">
        <h2 className="group__title">Updates</h2>
        {update.status !== 'unsupported' && (
          <label className="toggle">
            <span>
              <strong>Update automatically</strong>
              <span className="muted small">Checks GitHub for a new version and installs it when you quit.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={settings.autoUpdate}
              onChange={(e) => void run(() => bridge.setAutoUpdate(e.target.checked))}
            />
          </label>
        )}
        <div className="update-row">
          <p className="small" aria-live="polite">
            {updateText(update, snap.version)}
          </p>
          {update.status === 'ready' || (update.status === 'available' && update.manual) ? (
            <button className="btn btn--primary btn--sm" onClick={() => void run(() => bridge.installUpdate())}>
              {update.status === 'ready' ? 'Restart to update' : 'Download'}
            </button>
          ) : update.status !== 'unsupported' ? (
            <button
              className="btn btn--ghost btn--sm"
              disabled={update.status === 'checking' || update.status === 'downloading'}
              onClick={() => void bridge.checkForUpdates().then(setUpdate)}
            >
              Check now
            </button>
          ) : null}
        </div>
      </section>

      <section className="group">
        <h2 className="group__title">Privacy</h2>
        <ul className="facts">
          <li>Each account is its own Claude profile folder on this computer, like browser profiles.</li>
          <li>Your sign-in is never read, copied or uploaded. Claude keeps it encrypted with your system keychain.</li>
          <li>No analytics. The only network request is the update check to GitHub, which you can turn off.</li>
          <li>Removing an account moves its folder to the trash, so nothing is erased by accident.</li>
        </ul>
      </section>

      <section className="group group--last">
        <h2 className="group__title">About</h2>
        <div className="credit">
          <AppMark size={40} />
          <div>
            <p className="credit__name">
              {PRODUCT_NAME} <span className="muted">{snap.version}</span>
            </p>
            <p className="small">
              Made by{' '}
              <button type="button" className="link" onClick={() => void bridge.openLink('author')}>
                {AUTHOR_NAME}
              </button>
              {' · '}
              <button type="button" className="link" onClick={() => void bridge.openLink('brand')}>
                {BRAND_NAME}
              </button>
            </p>
            <p className="muted small">
              MIT License ·{' '}
              <button type="button" className="link link--muted" onClick={() => void bridge.openLink('source')}>
                Source on GitHub
              </button>
              {' · '}
              <button type="button" className="link link--muted" onClick={() => void bridge.openLink('website')}>
                Website
              </button>
            </p>
          </div>
        </div>
        <p className="muted small">
          An unofficial tool, not made by or affiliated with Anthropic. Use each account within Anthropic&apos;s terms:
          it&apos;s for keeping separate accounts apart, not for getting around usage limits.
        </p>
      </section>
    </div>
  );
}
