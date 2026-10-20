import { createE2EConfig } from 'tools-test-e2e/config';
import { E2E_CDN } from './scripts/cdn.ts';

// e2e-deploy fills the CDN before Playwright starts; registry.json exists only once it has
export default createE2EConfig({
  webServer: { command: `serve-cdn --dir ${E2E_CDN} --port 4350`, port: 4350, readyPath: '/registry.json' },
  overrides: { testDir: 'tests' },
});
