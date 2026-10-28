import { createE2EConfig } from 'tools-test-e2e/config';

// e2e-deploy fills the test CDN before Playwright starts; 0.0.2 of the sample is a version only overrides load
export default createE2EConfig({ cdn: {}, overrides: { testDir: 'tests' } });
