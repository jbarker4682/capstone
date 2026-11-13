import { reportDir } from 'tools-test-common/reports';
import { createE2EConfig } from '../config.ts';

// A smoke run against a deployed site: its own report folder, the site as baseURL, traces still kept (spec 013 Phase 5)
describe('createE2EConfig target and baseURL', () => {
  it('writes reports under e2e by default', () => {
    expect(createE2EConfig({ cdn: {} }).outputDir).toBe(reportDir('e2e'));
  });

  it('writes a smoke run under smoke', () => {
    expect(createE2EConfig({ target: 'smoke' }).outputDir).toBe(reportDir('smoke'));
  });

  it('tests a running site at baseURL, starting no server and keeping traces on failure', () => {
    const config = createE2EConfig({ target: 'smoke', baseURL: 'https://d111111abcdef8.cloudfront.net' });
    expect(config.use).toEqual({ baseURL: 'https://d111111abcdef8.cloudfront.net', trace: 'retain-on-failure' });
    expect(config.webServer).toBeUndefined();
  });

  it('has no baseURL when neither a server nor a site is given', () => {
    expect(createE2EConfig({}).use).toEqual({ trace: 'retain-on-failure' });
  });
});
