import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reportDir } from 'tools-test-common/reports';
import { emptyReportDir, lhciConfig, lhciReportDir, parseLhciArgs } from '../lhci.ts';

describe('parseLhciArgs', () => {
  it('audits /capstone on port 4370 from e2e.deploy.json by default', () => {
    expect(parseLhciArgs([])).toEqual({ config: 'e2e.deploy.json', urls: ['/capstone'], port: 4370, routes: [] });
  });

  it('takes several URLs, routes, a config and a service', () => {
    const options = parseLhciArgs([
      '--config',
      'lhci.deploy.json',
      '--url',
      '/capstone',
      '--url',
      '/capstone/chat',
      '--route',
      '/api/chat=http://127.0.0.1:4360',
      '--service',
      'PORT=4360 node main.js',
      '--service-ready',
      'http://127.0.0.1:4360/health',
    ]);
    expect(options).toEqual({
      config: 'lhci.deploy.json',
      urls: ['/capstone', '/capstone/chat'],
      port: 4370,
      routes: ['/api/chat=http://127.0.0.1:4360'],
      service: { command: 'PORT=4360 node main.js', ready: 'http://127.0.0.1:4360/health' },
    });
  });

  it.each([
    ['a URL that is not a path', ['--url', 'capstone'], '--url must be a path'],
    ['a port that is not a number', ['--port', 'abc'], '--port must be a port number'],
    ['a port out of range', ['--port', '70000'], '--port must be a port number'],
    ['a route without a target', ['--route', '/api/chat'], '--route must be <prefix>=<url>'],
    ['a service without a ready URL', ['--service', 'node main.js'], '--service and --service-ready go together'],
    ['an unknown option', ['--bogus'], 'e2e-lhci:'],
  ])('rejects %s', (_label, argv, message) => {
    expect(() => parseLhciArgs(argv)).toThrow(message);
  });
});

describe('lhciReportDir', () => {
  it('puts Lighthouse reports beside the e2e report folder', () => {
    expect(lhciReportDir()).toBe(join(reportDir('e2e'), '..', 'lhci'));
  });
});

describe('emptyReportDir', () => {
  it('removes an earlier run\'s reports and leaves the folder in place', () => {
    const root = mkdtempSync(join(tmpdir(), 'lhci-'));
    const dir = join(root, 'lhci');
    mkdirSync(join(dir, '.lighthouseci'), { recursive: true });
    writeFileSync(join(dir, 'earlier.report.html'), '<html></html>');
    emptyReportDir(dir);
    expect(existsSync(dir)).toBe(true);
    expect(readdirSync(dir)).toEqual([]);
    rmSync(root, { recursive: true, force: true });
  });

  it('creates a folder that does not exist yet', () => {
    const root = mkdtempSync(join(tmpdir(), 'lhci-'));
    emptyReportDir(join(root, 'nested', 'lhci'));
    expect(readdirSync(join(root, 'nested', 'lhci'))).toEqual([]);
    rmSync(root, { recursive: true, force: true });
  });
});

describe('lhciConfig', () => {
  const config = lhciConfig({
    baseUrl: 'http://127.0.0.1:4370',
    urls: ['/capstone', '/capstone/chat'],
    chromePath: '/browsers/chromium/chrome',
    outputDir: '/reports/lhci',
  });

  it('runs three desktop passes per URL in the given Chromium', () => {
    expect(config).toMatchObject({
      ci: {
        collect: {
          url: ['http://127.0.0.1:4370/capstone', 'http://127.0.0.1:4370/capstone/chat'],
          numberOfRuns: 3,
          chromePath: '/browsers/chromium/chrome',
          settings: { preset: 'desktop' },
        },
      },
    });
  });

  it('fails on accessibility below 1 or layout shift of 0.1 and more, and only warns on load timing', () => {
    expect(config).toMatchObject({
      ci: {
        assert: {
          assertions: {
            'categories:accessibility': ['error', { minScore: 1 }],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'largest-contentful-paint': ['warn', expect.anything()],
            'total-blocking-time': ['warn', expect.anything()],
          },
        },
      },
    });
  });

  it('writes the reports to the given folder', () => {
    expect(config).toMatchObject({ ci: { upload: { target: 'filesystem', outputDir: '/reports/lhci' } } });
  });
});
