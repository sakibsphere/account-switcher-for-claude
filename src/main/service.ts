import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActionResult,
  AppSnapshot,
  ClaudeInstall,
  CreateProfileInput,
  Profile,
  UpdateProfileInput,
} from '../shared/types';
import type { ProfileStore } from '../core/store';
import {
  childEnv,
  findClaudeExecutable,
  findDefaultDataDir,
  isPackageTarget,
  isProfileRunning,
  launchCommand,
  type LockProbe,
  type PlatformEnv,
} from '../core/platform';
import { DEFAULT_PROFILE_ID, isProfileColor, isProfileIcon, isProfileId, normalizeName } from '../core/validate';

export interface ServiceDeps {
  store: ProfileStore;
  platform: PlatformEnv;
  lock: LockProbe;
  /** Folder that holds one Claude profile directory per managed account. */
  profilesRoot: string;
  version: string;
  trash(p: string): Promise<void>;
  reveal(p: string): Promise<void>;
}

const ok = <T>(value: T): ActionResult<T> => ({ ok: true, value });
const fail = (error: string): ActionResult<never> => ({ ok: false, error });

function message(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong.';
}

export class SwitcherService {
  constructor(private readonly d: ServiceDeps) {}

  /** Absolute data dir for a profile, or null for Claude's own default profile. */
  dataDirFor(profile: Profile): string | null {
    if (profile.kind === 'default') return null;
    // The id is a validated UUID, so this join can never leave profilesRoot.
    return path.join(this.d.profilesRoot, profile.id);
  }

  claudeInstall(): ClaudeInstall {
    const custom = this.d.store.snapshot().settings.claudePath;
    if (custom && this.d.platform.exists(custom)) return { found: true, path: custom, source: 'custom' };
    const auto = findClaudeExecutable(this.d.platform);
    return auto ? { found: true, path: auto, source: 'auto' } : { found: false, path: null, source: 'none' };
  }

  isRunning(profile: Profile): boolean {
    const dir = this.dataDirFor(profile) ?? findDefaultDataDir(this.d.platform);
    return dir !== null && isProfileRunning(dir, this.d.lock);
  }

  snapshot(): AppSnapshot {
    const data = this.d.store.snapshot();
    const platform =
      this.d.platform.os === 'win32' || this.d.platform.os === 'darwin' || this.d.platform.os === 'linux'
        ? this.d.platform.os
        : 'other';
    return {
      profiles: data.profiles.map((p) => ({ ...p, running: this.isRunning(p) })),
      claude: this.claudeInstall(),
      settings: data.settings,
      platform,
      version: this.d.version,
    };
  }

  async open(id: unknown): Promise<ActionResult> {
    if (!isProfileId(id)) return fail('Unknown account.');
    const profile = this.d.store.get(id);
    if (!profile) return fail('That account no longer exists.');
    const claude = this.claudeInstall();
    if (!claude.found || !claude.path) {
      return fail('Claude desktop was not found. Choose its location in Settings.');
    }

    const dataDir = this.dataDirFor(profile);
    try {
      if (dataDir) fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    } catch (err) {
      return fail(`Couldn't create the account folder: ${message(err)}`);
    }

    let command: { file: string; args: string[] };
    try {
      command = launchCommand(this.d.platform.os, claude.path, dataDir, process.env.SystemRoot ?? 'C:\\Windows');
    } catch (err) {
      return fail(`Claude could not be started: ${message(err)}`);
    }
    const { file, args } = command;
    try {
      if (isPackageTarget(claude.path)) {
        // A hidden PowerShell step asks Windows to activate the package; Claude is started by
        // Windows, not as our child. It must not be detached: Start-Process needs a console.
        await runHidden(file, args, childEnv(process.env));
      } else {
        await spawnDetached(file, args, childEnv(process.env));
      }
    } catch (err) {
      return fail(`Claude could not be started: ${message(err)}`);
    }
    try {
      this.d.store.markOpened(profile.id);
    } catch {
      /* Claude is open; failing to record "last opened" must not turn that into an error */
    }
    return ok(undefined);
  }

  async create(input: unknown): Promise<ActionResult<Profile>> {
    if (typeof input !== 'object' || input === null) return fail('Invalid request.');
    const { name, color, icon } = input as Partial<CreateProfileInput>;
    const checked = normalizeName(name);
    if (!checked.ok) return fail(checked.error);
    if (!isProfileColor(color)) return fail('Pick one of the colors.');
    if (icon !== undefined && !isProfileIcon(icon)) return fail('Pick one of the icons.');
    try {
      return ok(this.d.store.create(checked.name, color, icon ?? 'initials'));
    } catch (err) {
      return fail(message(err));
    }
  }

  update(input: unknown): ActionResult<Profile> {
    if (typeof input !== 'object' || input === null) return fail('Invalid request.');
    const { id, name, color, icon } = input as Partial<UpdateProfileInput>;
    if (!isProfileId(id)) return fail('Unknown account.');
    if (color !== undefined && !isProfileColor(color)) return fail('Pick one of the colors.');
    if (icon !== undefined && !isProfileIcon(icon)) return fail('Pick one of the icons.');
    if (name !== undefined && typeof name !== 'string') return fail('Name must be text.');
    try {
      return ok(this.d.store.update(id, { name, color, icon }));
    } catch (err) {
      return fail(message(err));
    }
  }

  async remove(id: unknown): Promise<ActionResult> {
    if (!isProfileId(id)) return fail('Unknown account.');
    if (id === DEFAULT_PROFILE_ID) return fail("Claude's own profile can't be removed.");
    const profile = this.d.store.get(id);
    if (!profile) return fail('That account no longer exists.');
    if (this.isRunning(profile)) return fail(`Quit the "${profile.name}" Claude window first.`);

    const dir = this.dataDirFor(profile);
    if (dir && this.d.platform.exists(dir)) {
      try {
        // Trash, never hard delete: the user can still restore the sign-in and local data.
        await this.d.trash(dir);
      } catch (err) {
        return fail(`Couldn't move the account folder to the trash: ${message(err)}`);
      }
    }
    try {
      this.d.store.remove(id);
    } catch (err) {
      return fail(message(err));
    }
    return ok(undefined);
  }

  async reveal(id: unknown): Promise<ActionResult> {
    if (!isProfileId(id)) return fail('Unknown account.');
    const profile = this.d.store.get(id);
    if (!profile) return fail('That account no longer exists.');
    const dir = this.dataDirFor(profile) ?? findDefaultDataDir(this.d.platform);
    if (!dir || !this.d.platform.exists(dir)) return fail('This account has no folder yet. Open it once first.');
    try {
      await this.d.reveal(dir);
    } catch (err) {
      return fail(`Couldn't open the folder: ${message(err)}`);
    }
    return ok(undefined);
  }

  /** Write a setting, turning a failed save into a readable error instead of a rejected call. */
  private saveSetting(patch: Parameters<ProfileStore['setSettings']>[0]): ActionResult {
    try {
      this.d.store.setSettings(patch);
      return ok(undefined);
    } catch (err) {
      return fail(`Couldn't save the setting: ${message(err)}`);
    }
  }

  setClaudePath(p: string | null): ActionResult<ClaudeInstall> {
    if (p !== null && (!path.isAbsolute(p) || !this.d.platform.exists(p))) {
      return fail('That file does not exist.');
    }
    const saved = this.saveSetting({ claudePath: p });
    return saved.ok ? ok(this.claudeInstall()) : saved;
  }

  setCloseToTray(value: unknown): ActionResult {
    if (typeof value !== 'boolean') return fail('Invalid setting.');
    return this.saveSetting({ closeToTray: value });
  }

  setLaunchAtLogin(value: unknown, apply: (enabled: boolean) => void): ActionResult {
    if (typeof value !== 'boolean') return fail('Invalid setting.');
    try {
      apply(value);
    } catch (err) {
      return fail(`Couldn't change the startup setting: ${message(err)}`);
    }
    return this.saveSetting({ launchAtLogin: value });
  }

  setAutoUpdate(value: unknown): ActionResult {
    if (typeof value !== 'boolean') return fail('Invalid setting.');
    return this.saveSetting({ autoUpdate: value });
  }
}

/** Start Claude fully detached so it outlives the switcher and never shares our stdio. */
function runHidden(file: string, args: string[], env: Record<string, string>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: 'ignore', env, windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Windows did not start the Claude app in time.'));
    }, 20000);
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error('Windows could not start the installed Claude app.'));
    });
  });
}

function spawnDetached(file: string, args: string[], env: Record<string, string>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', env, windowsHide: false });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}
