import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

const MAX_BYTES = 256 * 1024;
let file: string | null = null;

/**
 * Tiny local log (userData/logs/main.log) for diagnosing startup problems. It stays on this
 * computer and rotates at 256 KB. It records the app version, launch arguments, this app's
 * executable path, the Claude install path, login item state and update status. It must never
 * hold account names, profile folders, sign-in data or tokens.
 */
export function log(message: string, detail?: unknown): void {
  try {
    if (!file) {
      const dir = path.join(app.getPath('userData'), 'logs');
      fs.mkdirSync(dir, { recursive: true });
      file = path.join(dir, 'main.log');
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.old`);
    }
    const extra = detail === undefined ? '' : ` ${detail instanceof Error ? detail.message : JSON.stringify(detail)}`;
    fs.appendFileSync(file, `${new Date().toISOString()} ${message}${extra}\n`);
  } catch {
    /* logging must never break the app */
  }
}
