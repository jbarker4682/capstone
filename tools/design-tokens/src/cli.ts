import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { generate } from './generate.ts';

const cwd = process.cwd();
try {
  const { count, module } = await generate(cwd);
  // Replaced only after a successful run, so a failure leaves the last good tokens in place
  const dir = join(cwd, 'src/generated');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'tokens.ts'), module);
  console.log(`design-tokens: ${count} tokens, themes light, dark`);
} catch (error) {
  console.error(stripVTControlCharacters(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
