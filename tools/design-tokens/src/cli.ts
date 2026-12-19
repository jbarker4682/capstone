import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { generate } from './generate.ts';

const cwd = process.cwd();
try {
  const { count, module, options } = await generate(cwd);
  // Replaced only after every option succeeds, so a failure leaves the last good tokens in place
  const dir = join(cwd, 'src/generated');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'systems'), { recursive: true });
  writeFileSync(join(dir, 'tokens.ts'), module);
  for (const option of options) {writeFileSync(join(dir, 'systems', `${option.key}.ts`), option.module);}
  console.log(`design-tokens: ${count} tokens, options ${options.map(({ key }) => key).join(', ')}, themes light, dark`);
} catch (error) {
  console.error(stripVTControlCharacters(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
