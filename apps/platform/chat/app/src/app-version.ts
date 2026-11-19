import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The app version: `version` in the package.json beside main.js, which tools-build writes from the app's own, so the
 * version every chat row records is the one the build carries (as platform-db-migrate-app reads it).
 */
export async function readAppVersion(folder: string): Promise<string> {
  const manifest: unknown = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  if (typeof manifest === 'object' && manifest !== null && 'version' in manifest && typeof manifest.version === 'string') {
    return manifest.version;
  }
  throw new Error('the package.json beside main.js has no version');
}
