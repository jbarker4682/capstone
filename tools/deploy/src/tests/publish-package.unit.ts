import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NOT_ENABLED, publishPackage, type Run } from '../publish-package.ts';

interface Call {
  command: string;
  args: string[];
}

// Stands in for pnpm and tar: pack writes a tarball where it is told to; tar answers with fixed output
function fakeRun(calls: Call[], pack: (folder: string) => void = (folder) => writeFileSync(join(folder, 'demo-0.0.1.tgz'), '')): Run {
  return (command, args) => {
    calls.push({ command, args });
    if (command === 'pnpm') {pack(args[2] ?? '');}
    if (args[0] === '-tzf') {return 'package/package.json\npackage/dist/index.js\n';}
    if (args[0] === '-xOzf') {return '{"name":"@jrb-capstone/demo","version":"0.0.1"}\n';}
    return '';
  };
}

describe('publishPackage', () => {
  it('refuses without --dry-run, running nothing', () => {
    const calls: Call[] = [];
    expect(() => publishPackage({ cwd: '/pkg', dryRun: false }, fakeRun(calls))).toThrow(NOT_ENABLED);
    expect(calls).toEqual([]);
  });

  it('packs into a temporary folder and prints the files and manifest', () => {
    const calls: Call[] = [];
    const output = publishPackage({ cwd: '/pkg', dryRun: true }, fakeRun(calls));
    expect(output).toBe(
      [
        'dry run: demo-0.0.1.tgz (not published)',
        'files:',
        'package/package.json\npackage/dist/index.js',
        'package.json:',
        '{"name":"@jrb-capstone/demo","version":"0.0.1"}',
      ].join('\n'),
    );
    const folder = calls[0]?.args[2] ?? '';
    expect(calls).toEqual([
      { command: 'pnpm', args: ['pack', '--pack-destination', folder] },
      { command: 'tar', args: ['-tzf', join(folder, 'demo-0.0.1.tgz')] },
      { command: 'tar', args: ['-xOzf', join(folder, 'demo-0.0.1.tgz'), 'package/package.json'] },
    ]);
    expect(existsSync(folder)).toBe(false);
  });

  it('never publishes or reads registry credentials', () => {
    const calls: Call[] = [];
    publishPackage({ cwd: '/pkg', dryRun: true }, fakeRun(calls));
    expect(calls.filter(({ command }) => command === 'pnpm').map(({ args }) => args[0])).toEqual(['pack']);
    expect(calls.flatMap(({ args }) => args).some((arg) => /npmrc|_authToken/.test(arg))).toBe(false);
  });

  it('removes the temporary folder when packing fails', () => {
    const calls: Call[] = [];
    let folder = '';
    const failing = fakeRun(calls, (dir) => {
      folder = dir;
      throw new Error('pack failed');
    });
    expect(() => publishPackage({ cwd: '/pkg', dryRun: true }, failing)).toThrow('pack failed');
    expect(existsSync(folder)).toBe(false);
  });
});
