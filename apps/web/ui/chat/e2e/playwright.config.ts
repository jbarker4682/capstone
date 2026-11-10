import { createE2EConfig } from 'tools-test-e2e/config';

// e2e-deploy publishes chat-app and the host into this project's test CDN before Playwright starts
export default createE2EConfig({ cdn: {} });
