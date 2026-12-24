import { execSync } from 'node:child_process';

// The callback Nx runs after writing the tree; none when the caller installs later (FR-014).
export function installCallback(skipInstall: boolean | undefined): (() => void) | undefined {
  if (skipInstall) {return undefined;}
  return () => {
    execSync('pnpm install', { stdio: 'inherit' });
  };
}
