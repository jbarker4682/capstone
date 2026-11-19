import { createE2EConfig } from 'tools-test-e2e/config';
import { CHAT_PORT, chatService, dataMcpService } from './tests/e2e/service-settings.ts';

// chat-e2e:e2e-real (spec 012 T034, US6 scenario 3): the browser suite's stack with a real Ollama in place of the fake
// model, run by hand, never by affected or CI. OLLAMA_HOST and OLLAMA_MODEL choose the model; the host defaults to a
// local Ollama and the model to the chat service's own default
const host = process.env['OLLAMA_HOST'] ?? 'http://127.0.0.1:11434';

export default createE2EConfig({
  cdn: { routes: { '/api/chat': `http://127.0.0.1:${CHAT_PORT}` } },
  services: [dataMcpService(), chatService({ provider: 'ollama', host, model: process.env['OLLAMA_MODEL'] })],
  // A real model takes minutes for a few turns, a cold one longer to load
  overrides: { testDir: 'real', workers: 1, timeout: 600_000 },
});
