import { realpathSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const OVERRIDE = 'CAPSTONE_GOVERNANCE_DIR';

// A capstone checkout with its nested governance folder, and a second governance folder outside it.
export function setup() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'governance-root-')));
  const capstone = join(base, 'capstone');
  const nested = join(capstone, '.governance');
  const outside = join(base, 'governance');
  mkdirSync(nested, { recursive: true });
  mkdirSync(outside);
  // git rev-parse --show-toplevel, the one git call recordFolder makes: the spec folder is in the capstone checkout.
  const io = (env: NodeJS.ProcessEnv = {}) => ({ env, run: () => Promise.resolve({ code: 0, stdout: `${capstone}\n`, stderr: '' }) });
  const writeRecord = (folder: string) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'critique.md'), '# Critique: Sample\n');
  };
  return { base, capstone, nested, outside, io, writeRecord };
}
