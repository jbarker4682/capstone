import { createE2EConfig } from 'tools-test-e2e/config';
import { CHAT_MAIN, CHAT_PORT, chatSettings, commandSettings, DATA_MCP_MAIN, DATA_MCP_PORT, dataMcpSettings, MODEL_PORT } from './tests/e2e/service-settings.ts';

// The built services, as they would run in production, on the database and secrets with-postgres made for this run,
// with the fake model answering from the scripted replies
export default createE2EConfig({
  webServer: { command: `${commandSettings(chatSettings(CHAT_PORT))} node ${CHAT_MAIN}`, port: CHAT_PORT, readyPath: '/health' },
  services: [
    { command: `${commandSettings(dataMcpSettings())} node ${DATA_MCP_MAIN}`, port: DATA_MCP_PORT, readyPath: '/health' },
    { command: `fake-ollama --replies fixtures/model-replies.json --port ${MODEL_PORT}`, port: MODEL_PORT, readyPath: '/' },
  ],
});
