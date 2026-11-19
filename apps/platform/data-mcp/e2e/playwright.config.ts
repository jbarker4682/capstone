import { createE2EConfig } from 'tools-test-e2e/config';
import { PORT, serviceSettings } from './tests/e2e/service-settings.ts';

const settings = Object.entries(serviceSettings())
  .map(([name, value]) => `${name}=${value}`)
  .join(' ');

// The built service, as it would run in production, on the database and secrets with-postgres made for this run
export default createE2EConfig({
  webServer: {
    command: `${settings} node ../../../../dist/apps/platform/data-mcp/app/main.js`,
    port: PORT,
    readyPath: '/health',
  },
});
