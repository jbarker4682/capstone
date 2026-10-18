import { createE2EConfig } from 'tools-test-e2e/config';

export const SHELL_PORT = 4330;

export default createE2EConfig({
  webServer: { command: 'node shell/serve.ts', port: SHELL_PORT },
  overrides: { globalSetup: './global-setup.ts' },
});
