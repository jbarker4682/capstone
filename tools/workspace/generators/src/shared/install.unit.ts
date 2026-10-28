import { execSync } from 'node:child_process';
import { installCallback } from './install.ts';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

describe('installCallback', () => {
  beforeEach(() => vi.mocked(execSync).mockClear());

  it('returns no callback when skipInstall is set', () => {
    expect(installCallback(true)).toBeUndefined();
  });

  it('returns a callback that runs pnpm install by default', () => {
    installCallback(undefined)?.();
    expect(execSync).toHaveBeenCalledWith('pnpm install', { stdio: 'inherit' });
  });
});
