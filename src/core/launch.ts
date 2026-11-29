import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { isPackageTarget } from './platform';

export type SpawnFn = (file: string, args: string[], options: SpawnOptions) => ChildProcess;

/** How long Windows gets to activate the Claude package before we give up. */
const PACKAGE_TIMEOUT_MS = 20000;

/**
 * Start Claude with a command from `launchCommand`. Shared by the app and the Claude extension.
 *
 * - A package target ("shell:AppsFolder\...") runs a hidden PowerShell step that asks Windows to
 *   activate the package; Claude is started by Windows, not as our child. That step must not be
 *   detached: Start-Process needs a console. Resolves once PowerShell exits successfully.
 * - Anything else is started fully detached, so Claude outlives us and never shares our stdio.
 */
export function startClaude(
  target: string,
  command: { file: string; args: string[] },
  env: Record<string, string>,
  spawnFn: SpawnFn = spawn,
): Promise<void> {
  return isPackageTarget(target)
    ? runHidden(command.file, command.args, env, spawnFn)
    : spawnDetached(command.file, command.args, env, spawnFn);
}

function runHidden(file: string, args: string[], env: Record<string, string>, spawnFn: SpawnFn): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnFn(file, args, { stdio: 'ignore', env, windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Windows did not start the Claude app in time.'));
    }, PACKAGE_TIMEOUT_MS);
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

function spawnDetached(file: string, args: string[], env: Record<string, string>, spawnFn: SpawnFn): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnFn(file, args, { detached: true, stdio: 'ignore', env, windowsHide: false });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}
