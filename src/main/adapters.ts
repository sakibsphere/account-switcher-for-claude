import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { StoreFs } from '../core/store';
import type { LockProbe, Os, PlatformEnv } from '../core/platform';

export function currentOs(): Os {
  if (process.platform === 'win32' || process.platform === 'darwin') return process.platform;
  return 'linux';
}

function errorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : 'UNKNOWN';
}

export const nodeStoreFs: StoreFs = {
  readFile(file) {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (errorCode(err) === 'ENOENT') return null;
      throw err;
    }
  },
  writeFileAtomic(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, data, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  },
  rename(from, to) {
    fs.renameSync(from, to);
  },
};

export function nodePlatformEnv(): PlatformEnv {
  return {
    os: currentOs(),
    home: os.homedir(),
    env: process.env,
    exists(p) {
      // lstat, not stat: Windows app execution aliases are reparse points that stat cannot follow.
      try {
        fs.lstatSync(p);
        return true;
      } catch {
        return false;
      }
    },
    list(dir) {
      try {
        return fs.readdirSync(dir);
      } catch {
        return [];
      }
    },
  };
}

export function nodeLockProbe(): LockProbe {
  return {
    os: currentOs(),
    hostname: os.hostname(),
    openForWrite(p) {
      try {
        fs.closeSync(fs.openSync(p, 'r+'));
        return null;
      } catch (err) {
        return errorCode(err);
      }
    },
    readLink(p) {
      try {
        return fs.readlinkSync(p);
      } catch {
        return null;
      }
    },
    pidAlive(pid) {
      try {
        process.kill(pid, 0);
        return true;
      } catch (err) {
        return errorCode(err) === 'EPERM';
      }
    },
  };
}
