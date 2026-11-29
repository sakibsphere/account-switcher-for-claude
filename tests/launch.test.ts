import { EventEmitter } from 'node:events';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { startClaude, type SpawnFn } from '../src/core/launch';
import { launchCommand } from '../src/core/platform';

type FakeChild = EventEmitter & { unref: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn> };

function fakeSpawn(): { spawnFn: SpawnFn; calls: { file: string; args: string[]; options: SpawnOptions }[]; child: FakeChild } {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() }) as FakeChild;
  const calls: { file: string; args: string[]; options: SpawnOptions }[] = [];
  const spawnFn: SpawnFn = (file, args, options) => {
    calls.push({ file, args, options });
    return child as unknown as ChildProcess;
  };
  return { spawnFn, calls, child };
}

const PACKAGE = 'shell:AppsFolder\\AnthropicPBC.Claude_pzs8sxrjxfjjc!Claude';
const EXE = 'C:\\Users\\ada\\AppData\\Local\\AnthropicClaude\\claude.exe';
const env = { SystemRoot: 'D:\\Win' };

describe('startClaude', () => {
  it('runs a package target hidden and not detached, and waits for PowerShell to exit', async () => {
    const { spawnFn, calls, child } = fakeSpawn();
    const command = launchCommand('win32', PACKAGE, 'C:\\p\\1', env.SystemRoot);
    const started = startClaude(PACKAGE, command, env, spawnFn);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.file).toBe('D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    expect(calls[0]!.options.detached).toBeUndefined();
    expect(calls[0]!.options.windowsHide).toBe(true);
    expect(calls[0]!.options.env).toBe(env);
    child.emit('spawn');
    child.emit('exit', 0);
    await expect(started).resolves.toBeUndefined();
    expect(child.unref).not.toHaveBeenCalled();
  });

  it('rejects when the package activation step fails', async () => {
    const { spawnFn, child } = fakeSpawn();
    const started = startClaude(PACKAGE, launchCommand('win32', PACKAGE, null), env, spawnFn);
    child.emit('exit', 1);
    await expect(started).rejects.toThrow('Windows could not start the installed Claude app.');
  });

  it('starts a regular executable detached and lets it go once spawned', async () => {
    const { spawnFn, calls, child } = fakeSpawn();
    const started = startClaude(EXE, launchCommand('win32', EXE, 'C:\\p\\1'), env, spawnFn);
    expect(calls[0]!.file).toBe(EXE);
    expect(calls[0]!.args).toEqual(['--user-data-dir=C:\\p\\1']);
    expect(calls[0]!.options.detached).toBe(true);
    child.emit('spawn');
    await expect(started).resolves.toBeUndefined();
    expect(child.unref).toHaveBeenCalledOnce();
  });

  it('rejects when a regular executable cannot be spawned', async () => {
    const { spawnFn, child } = fakeSpawn();
    const started = startClaude(EXE, launchCommand('win32', EXE, null), env, spawnFn);
    child.emit('error', new Error('ENOENT'));
    await expect(started).rejects.toThrow('ENOENT');
  });
});
