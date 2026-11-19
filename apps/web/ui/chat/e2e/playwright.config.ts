import { createE2EConfig } from 'tools-test-e2e/config';
import { CHAT_PORT, chatService, dataMcpService, fakeModelService } from './tests/e2e/service-settings.ts';

// e2e-deploy publishes chat-app and the host into this project's test CDN; behind its /api/chat route, the built chat
// service runs on the database and secrets with-postgres made for this run, with the fake model and the data service
export default createE2EConfig({
  cdn: { routes: { '/api/chat': `http://127.0.0.1:${CHAT_PORT}` } },
  services: [dataMcpService(), fakeModelService(), chatService({ provider: 'fake' })],
  // One owner's data for every test: a count read before a change must not see another test's change
  overrides: { workers: 1 },
});
