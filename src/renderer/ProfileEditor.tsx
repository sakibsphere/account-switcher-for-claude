import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { PROFILE_COLORS, PROFILE_ICONS, type ProfileColor, type ProfileIcon } from '../shared/types';
import { Avatar, COLOR_LABELS, ICON_COMPONENTS, ICON_LABELS } from './avatar';
import { initials } from './format';

export interface ProfileDraft {
  name: string;
  icon: ProfileIcon;
  color: ProfileColor;
}

interface Props {
  mode: 'create' | 'edit';
  initial: ProfileDraft;
  /** The default "Main" account keeps Claude's own profile; it can be renamed and restyled. */
  isDefault?: boolean;
  onCancel(): void;
  /** Resolve with an error message to show, or null when saved. */
  onSave(draft: ProfileDraft): Promise<string | null>;
}

export function ProfileEditor({ mode, initial, isDefault = false, onCancel, onSave }: Props) {
  const [draft, setDraft] = useState<ProfileDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const sheetRef = useRef<HTMLFormElement>(null);
  const [scrollable, setScrollable] = useState(false);

  // Show a divider above the buttons only when the sheet actually scrolls.
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const check = () => setScrollable(el.scrollHeight > el.clientHeight + 1);
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setError(null);
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        ref={sheetRef}
        className={`sheet${scrollable ? ' is-scrollable' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="editor-title"
        onSubmit={async (e) => {
          e.preventDefault();
          if (saving) return;
          setSaving(true);
          try {
            setError(await onSave({ ...draft, name: draft.name.trim() }));
          } catch {
            setError('Something went wrong. Please try again.');
          } finally {
            setSaving(false);
          }
        }}
      >
        <header className="sheet__head">
          <h2 id="editor-title">{mode === 'create' ? 'Add a Claude account' : 'Edit account'}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <div className="identity">
          <Avatar name={draft.name || 'Aa'} icon={draft.icon} color={draft.color} size="lg" />
          <label className="field identity__field">
            <span className="field__label">Name</span>
            <input
              autoFocus
              value={draft.name}
              maxLength={60}
              aria-invalid={error ? true : undefined}
              // Editing: select the current name so typing replaces it.
              onFocus={(e) => mode === 'edit' && e.currentTarget.select()}
              onChange={(e) => set('name', e.target.value)}
            />
            {isDefault && <span className="muted small">Your usual Claude sign-in</span>}
          </label>
        </div>

        <fieldset className="field">
          <legend className="field__label">Icon</legend>
          <div className="icon-grid" role="radiogroup" aria-label="Icon">
            {PROFILE_ICONS.map((icon) => {
              const Icon = icon === 'initials' ? null : ICON_COMPONENTS[icon];
              const selected = draft.icon === icon;
              return (
                <button
                  key={icon}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={ICON_LABELS[icon]}
                  title={ICON_LABELS[icon]}
                  className={`icon-choice${selected ? ` is-selected tone-${draft.color}` : ''}`}
                  onClick={() => set('icon', icon)}
                >
                  {Icon ? <Icon size={18} strokeWidth={1.9} /> : <span className="icon-choice__text">{initials(draft.name || 'Aa')}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend className="field__label">Color</legend>
          <div className="swatches" role="radiogroup" aria-label="Color">
            {PROFILE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={draft.color === c}
                aria-label={COLOR_LABELS[c]}
                title={COLOR_LABELS[c]}
                className={`swatch tone-${c}`}
                onClick={() => set('color', c)}
              >
                {draft.color === c && <Check size={14} strokeWidth={3} aria-hidden />}
              </button>
            ))}
          </div>
        </fieldset>

        {mode === 'create' && (
          <p className="hint">
            Claude opens in its own window for this account. Sign in there once; after that it always opens signed in.
          </p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <footer className="sheet__actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {mode === 'create' ? (saving ? 'Adding' : 'Add and open Claude') : saving ? 'Saving' : 'Save'}
          </button>
        </footer>
      </form>
    </div>
  );
}
