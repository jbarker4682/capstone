import { createE2EConfig } from 'tools-test-e2e/config';
import { CHAT_PORT, chatService, dataMcpService } from './tests/e2e/service-settings.ts';

// chat-e2e:e2e-real (spec 012 T034, US6 scenario 3): the browser suite's stack with a real model in place of the fake
// one, run by hand, never by affected or CI. AI_PROVIDER and AI_MODEL choose the provider and model, as on the service
// (ADR 0088); the provider's own settings (OLLAMA_HOST, say) and any key reach the service from this run's environment,
// for example under `bws run` (ADR 0089), and SECRET_SOURCE=env reads the key from there
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {throw new Error(`${name} is required for e2e-real (the chat service's AI setting)`);}
  return value;
}

export default createE2EConfig({
  cdn: { routes: { '/api/chat': `http://127.0.0.1:${CHAT_PORT}` } },
  services: [dataMcpService(), chatService({ AI_PROVIDER: required('AI_PROVIDER'), AI_MODEL: required('AI_MODEL'), SECRET_SOURCE: 'env' })],
  // A real model takes minutes for a few turns, a cold one longer to load
  overrides: { testDir: 'real', workers: 1, timeout: 600_000 },
});
