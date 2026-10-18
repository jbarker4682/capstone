import { createE2EConfig } from 'tools-test-e2e/config';

export default createE2EConfig({
  webServer: { command: 'node shell/serve.ts', port: 4340 },
  overrides: { globalSetup: './global-setup.ts' },
});
