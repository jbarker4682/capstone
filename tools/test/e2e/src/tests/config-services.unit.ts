import { cdnDir } from 'tools-test-common/reports';
import { createE2EConfig } from '../config.ts';

const api = { command: 'with-postgres -- node main.js', port: 4360, readyPath: '/health' };
const model = { command: 'fake-ollama --replies fixtures/replies.json --port 4370', port: 4370 };

describe('createE2EConfig services', () => {
  it('starts the CDN with its routes, then each service in order, each waiting for its own ready path', () => {
    const config = createE2EConfig({ cdn: { routes: { '/api/chat': 'http://127.0.0.1:4360' } }, services: [api, model] });
    expect(config.webServer).toEqual([
      {
        command: `serve-cdn --dir ${cdnDir()} --port 4350 --route /api/chat=http://127.0.0.1:4360`,
        url: 'http://127.0.0.1:4350/registry.json',
        reuseExistingServer: false,
        timeout: 30_000,
      },
      {
        command: api.command,
        url: 'http://127.0.0.1:4360/health',
        reuseExistingServer: false,
        timeout: 120_000,
        gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      },
      {
        command: model.command,
        url: 'http://127.0.0.1:4370',
        reuseExistingServer: false,
        timeout: 120_000,
        gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      },
    ]);
    expect(config.use?.baseURL).toBe('http://127.0.0.1:4350');
  });

  it('starts services after a project web server too', () => {
    const config = createE2EConfig({ webServer: { command: 'serve-static public 4310', port: 4310 }, services: [model] });
    expect(Array.isArray(config.webServer) && config.webServer.map((server) => server.url)).toEqual([
      'http://127.0.0.1:4310',
      'http://127.0.0.1:4370',
    ]);
  });

  it('keeps a single entry when there are no services, with any routes on the CDN command', () => {
    const config = createE2EConfig({ cdn: { routes: { '/api/a': 'http://127.0.0.1:1', '/api/b': 'http://127.0.0.1:2' } } });
    expect(config.webServer).toMatchObject({
      command: `serve-cdn --dir ${cdnDir()} --port 4350 --route /api/a=http://127.0.0.1:1 --route /api/b=http://127.0.0.1:2`,
    });
    expect(createE2EConfig({ cdn: {}, services: [] }).webServer).not.toBeInstanceOf(Array);
  });
});
