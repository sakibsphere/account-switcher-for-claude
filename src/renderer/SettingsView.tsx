import { ArrowLeft, CheckCircle2, CircleAlert } from 'lucide-react';
import type { AppSnapshot, SwitcherApi } from '../shared/types';
import { AUTHOR_NAME, BRAND_NAME, PRODUCT_NAME } from '../shared/brand';
import { AppMark } from './AppMark';

interface Props {
  snap: AppSnapshot;
  bridge: SwitcherApi;
  onBack(): void;
  onChanged(): Promise<void>;
  onError(text: string): void;
}

export function SettingsView({ snap, bridge, onBack, onChanged, onError }: Props) {
  const { claude, settings } = snap;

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
            {claude.path && <code className="path">{claude.path}</code>}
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
        <h2 className="group__title">Privacy</h2>
        <ul className="facts">
          <li>Each account is its own Claude profile folder on this computer, like browser profiles.</li>
          <li>Your sign-in is never read, copied or uploaded. Claude keeps it encrypted with your system keychain.</li>
          <li>No network requests, no analytics.</li>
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
              Made by <strong>{AUTHOR_NAME}</strong> · {BRAND_NAME}
            </p>
            <p className="muted small">MIT License · open source</p>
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
