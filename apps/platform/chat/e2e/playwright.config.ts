import { createE2EConfig } from 'tools-test-e2e/config';
import { SERVICE_SETTINGS } from './tests/e2e/service-settings.ts';

const settings = Object.entries(SERVICE_SETTINGS)
  .map(([name, value]) => `${name}=${value}`)
  .join(' ');

// The built service, as it would run in production; 4360 keeps clear of the test CDN (4350) and the default 3000
export default createE2EConfig({
  webServer: {
    command: `${settings} PORT=4360 node ../../../../dist/apps/platform/chat/app/main.js`,
    port: 4360,
    readyPath: '/health',
  },
});
