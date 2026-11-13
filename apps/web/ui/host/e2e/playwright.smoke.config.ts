import { createE2EConfig } from 'tools-test-e2e/config';

// host-e2e:smoke (spec 013 Phase 5, P6). With CLOUDFRONT_URL set (deploy.yml, T030) it tests that live site and starts
// nothing; without it, the local test CDN that host-e2e:smoke-deploy filled, with the chat API behind /api/chat, run the
// same way as host-e2e:lhci (unreachable database and model: health and the trace relay need neither).
const live = process.env['CLOUDFRONT_URL'];
// Its own port, not lhci's 4371, so a smoke run never meets a chat API another target left running
const CHAT_PORT = 4372;
const chatApi = {
  command: `DATABASE_URL=postgres://e2e@127.0.0.1:1/e2e OLLAMA_HOST=http://127.0.0.1:1 PORT=${CHAT_PORT} node ../../../../../dist/apps/platform/chat/app/main.js`,
  port: CHAT_PORT,
  readyPath: '/health',
};

export default live
  ? createE2EConfig({ target: 'smoke', baseURL: live, overrides: { testDir: 'smoke' } })
  : createE2EConfig({
      target: 'smoke',
      cdn: { routes: { '/api/chat': `http://127.0.0.1:${CHAT_PORT}` } },
      services: [chatApi],
      overrides: { testDir: 'smoke' },
    });
