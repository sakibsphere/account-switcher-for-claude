import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, FolderOpen, Loader2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { ProfileView } from '../shared/types';
import { relativeTime } from './format';
import { Avatar } from './avatar';

interface Props {
  profile: ProfileView;
  shortcut: number | null;
  busy: boolean;
  onOpen(): void;
  onEdit(): void;
  onReveal(): void;
  onRemove(): void;
}

export function AccountRow({ profile, shortcut, busy, onOpen, onEdit, onReveal, onRemove }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuOpen]);

  const status = profile.running
    ? 'Open now'
    : profile.lastOpenedAt
      ? `Last opened ${relativeTime(profile.lastOpenedAt)}`
      : profile.kind === 'default'
        ? 'Your usual Claude sign-in'
        : 'Not signed in yet';

  if (confirming) {
    return (
      <li className="row row--confirm">
        <div className="confirm">
          <p>
            Remove <strong>{profile.name}</strong>? Its Claude sign-in and local data go to the trash.
          </p>
          <div className="confirm__actions">
            <button className="btn btn--ghost btn--sm" onClick={() => setConfirming(false)} autoFocus>
              Keep
            </button>
            <button
              className="btn btn--danger btn--sm"
              onClick={() => {
                setConfirming(false);
                onRemove();
              }}
            >
              Remove
            </button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className={`row${profile.running ? ' is-running' : ''}`}>
      <button
        className="row__main"
        onClick={onOpen}
        disabled={busy}
        aria-label={`${profile.running ? 'Switch to' : 'Open'} ${profile.name}`}
        title={shortcut ? `Press ${shortcut}` : undefined}
      >
        <Avatar name={profile.name} icon={profile.icon} color={profile.color} running={profile.running} />
        <span className="row__text">
          <span className="row__name">{profile.name}</span>
          <span className="row__status">{status}</span>
        </span>
        <span className="row__action" aria-hidden="true">
          {busy ? (
            <Loader2 size={15} className="spin" />
          ) : (
            <>
              <span className="row__action-label">{profile.running ? 'Switch' : 'Open'}</span>
              <ArrowRight size={14} strokeWidth={2} />
            </>
          )}
        </span>
      </button>

      <div className="row__more" ref={menuRef}>
        <button
          className="icon-btn"
          aria-label={`More for ${profile.name}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <MoreHorizontal size={18} strokeWidth={1.75} />
        </button>
        {menuOpen && (
          <div className="menu" id={menuId} role="menu">
            <button
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onEdit();
              }}
            >
              <Pencil size={15} strokeWidth={1.75} aria-hidden /> Edit name and icon
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onReveal();
              }}
            >
              <FolderOpen size={15} strokeWidth={1.75} aria-hidden /> Show profile folder
            </button>
            {profile.kind === 'managed' && (
              <button
                role="menuitem"
                className="menu__danger"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirming(true);
                }}
              >
                <Trash2 size={15} strokeWidth={1.75} aria-hidden /> Remove account
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
