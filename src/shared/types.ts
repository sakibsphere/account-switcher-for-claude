/**
 * Types shared by the main process, the preload bridge and the renderer.
 * Keep this file free of runtime imports so the sandboxed preload can use it
 * with `import type` only.
 */

/** Avatar background colors, tuned to sit with Claude's warm palette. */
export const PROFILE_COLORS = [
  'terracotta',
  'clay',
  'sand',
  'olive',
  'sage',
  'sky',
  'slate',
  'plum',
  'rose',
  'charcoal',
] as const;

export type ProfileColor = (typeof PROFILE_COLORS)[number];

/** Avatar pictures, like browser profile icons. "initials" shows the account's initials. */
export const PROFILE_ICONS = [
  'initials',
  'user',
  'briefcase',
  'house',
  'code',
  'graduation-cap',
  'rocket',
  'palette',
  'heart',
  'star',
  'coffee',
  'camera',
  'leaf',
  'flame',
  'globe',
  'flask',
  'pen',
  'gamepad',
  'plane',
  'cat',
  'dog',
  'mountain',
  'sun',
  'moon',
  'zap',
] as const;

export type ProfileIcon = (typeof PROFILE_ICONS)[number];

export type ProfileKind = 'default' | 'managed';

export interface Profile {
  /** "default" for Claude's own profile, otherwise a random UUID. */
  id: string;
  name: string;
  color: ProfileColor;
  icon: ProfileIcon;
  kind: ProfileKind;
  createdAt: string;
  lastOpenedAt: string | null;
}

export interface Settings {
  /** Absolute path to the Claude executable chosen by the user, or null to auto-detect. */
  claudePath: string | null;
  /** Keep the app running in the tray when its window is closed. */
  closeToTray: boolean;
  /** Start the app quietly in the tray when the user signs in to the computer. */
  launchAtLogin: boolean;
}

export interface StoreData {
  version: 1;
  profiles: Profile[];
  settings: Settings;
}

export interface ProfileView extends Profile {
  running: boolean;
}

export interface ClaudeInstall {
  found: boolean;
  path: string | null;
  source: 'auto' | 'custom' | 'none';
}

export interface AppSnapshot {
  profiles: ProfileView[];
  claude: ClaudeInstall;
  settings: Settings;
  platform: 'win32' | 'darwin' | 'linux' | 'other';
  version: string;
}

export interface CreateProfileInput {
  name: string;
  color: ProfileColor;
  icon: ProfileIcon;
}

export interface UpdateProfileInput {
  id: string;
  name?: string;
  color?: ProfileColor;
  icon?: ProfileIcon;
}

export type ActionResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

/** The API the preload script exposes on `window.switcher`. */
export interface SwitcherApi {
  getSnapshot(): Promise<AppSnapshot>;
  openProfile(id: string): Promise<ActionResult>;
  createProfile(input: CreateProfileInput): Promise<ActionResult<Profile>>;
  updateProfile(input: UpdateProfileInput): Promise<ActionResult<Profile>>;
  removeProfile(id: string): Promise<ActionResult>;
  revealProfile(id: string): Promise<ActionResult>;
  chooseClaudePath(): Promise<ActionResult<ClaudeInstall>>;
  resetClaudePath(): Promise<ActionResult<ClaudeInstall>>;
  setCloseToTray(value: boolean): Promise<ActionResult>;
  setLaunchAtLogin(value: boolean): Promise<ActionResult>;
}
