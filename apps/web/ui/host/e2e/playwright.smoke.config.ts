import { createE2EConfig } from 'tools-test-e2e/config';

// host-e2e:smoke (spec 013 Phase 5, P6). With CLOUDFRONT_URL set (deploy.yml, T030) it tests that live site and starts
// nothing; without it, the local test CDN that host-e2e:smoke-deploy filled, with the chat API behind /api/chat, run the
// same way as host-e2e:lhci (unreachable database and model: health and the trace relay need neither).
const live = process.env['CLOUDFRONT_URL'];
// Its own port, not lhci's 4371, so a smoke run never meets a chat API another target left running
const CHAT_PORT = 4372;
// Well-formed settings nothing listens on, as host-e2e:lhci passes them; the secret names are the defaults, which nothing
// reads, since health and the trace relay reach no database (ADR 0089)
const CHAT_SETTINGS = [
  'DATABASE_URL=postgres://e2e@127.0.0.1:1/e2e',
  'DATA_MCP_URL=http://127.0.0.1:1',
  'AI_PROVIDER=ollama',
  'AI_MODEL=fake-model',
  'OLLAMA_HOST=http://127.0.0.1:1',
  'AUTH_MODE=local',
];
const chatApi = {
  command: `${CHAT_SETTINGS.join(' ')} PORT=${CHAT_PORT} node ../../../../../dist/apps/platform/chat/app/main.js`,
  port: CHAT_PORT,
  readyPath: '/health',
};

// The page checks follow the sign-in gate: the live registry.json carries `auth` (release-s3 copies HostAuth in), so a
// visitor without a session is sent to sign in; the local test registry has none, so the workspace shows ungated
const LIVE_TESTS = ['live.spec.ts', 'signed-out.spec.ts'];
const LOCAL_TESTS = ['live.spec.ts', 'workspace.spec.ts'];

export default live
  ? createE2EConfig({ target: 'smoke', baseURL: live, overrides: { testDir: 'smoke', testMatch: LIVE_TESTS } })
  : createE2EConfig({
      target: 'smoke',
      cdn: { routes: { '/api/chat': `http://127.0.0.1:${CHAT_PORT}` } },
      services: [chatApi],
      overrides: { testDir: 'smoke', testMatch: LOCAL_TESTS },
    });
