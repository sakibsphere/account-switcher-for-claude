import { PROFILE_COLORS, PROFILE_ICONS, type ProfileColor, type ProfileIcon } from '../shared/types';

export const DEFAULT_PROFILE_ID = 'default';
export const NAME_MAX_LENGTH = 40;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Characters that can hide or spoof how a name looks: control characters (Cc) and
 * invisible format characters (Cf: bidi overrides, zero-width spaces, word joiners, BOM).
 */
const UNSAFE_CHARS_RE = /[\p{Cc}\p{Cf}]/gu;

export function isManagedProfileId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isProfileId(value: unknown): value is string {
  return value === DEFAULT_PROFILE_ID || isManagedProfileId(value);
}

export function isProfileColor(value: unknown): value is ProfileColor {
  return typeof value === 'string' && (PROFILE_COLORS as readonly string[]).includes(value);
}

export function isProfileIcon(value: unknown): value is ProfileIcon {
  return typeof value === 'string' && (PROFILE_ICONS as readonly string[]).includes(value);
}

export type NameCheck = { ok: true; name: string } | { ok: false; error: string };

export function normalizeName(value: unknown): NameCheck {
  if (typeof value !== 'string') return { ok: false, error: 'Name must be text.' };
  const name = value.normalize('NFC').replace(UNSAFE_CHARS_RE, '').replace(/\s+/g, ' ').trim();
  if (name.length === 0) return { ok: false, error: 'Give the account a name.' };
  if ([...name].length > NAME_MAX_LENGTH) {
    return { ok: false, error: `Keep the name to ${NAME_MAX_LENGTH} characters or fewer.` };
  }
  return { ok: true, name };
}

/** Comparison key for names: "Work", "WORK" and full-width "Ｗｏｒｋ" are the same account. */
export function nameKey(name: string): string {
  return name.normalize('NFKC').toLocaleLowerCase();
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

/** An absolute path on Windows (C:\..., \\server\...) or POSIX (/...). */
export function isAbsolutePath(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(value) && !value.includes('\0');
}
