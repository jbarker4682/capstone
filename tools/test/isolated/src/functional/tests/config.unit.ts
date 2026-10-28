import { fileURLToPath } from 'node:url';
import { createFunctionalTestConfig } from '../config.ts';

const globalSetup = fileURLToPath(new URL('../../postgres/global-setup.ts', import.meta.url));

describe('createFunctionalTestConfig in Node mode', () => {
  it('runs tests in Node, not a browser', () => {
    const config = createFunctionalTestConfig({ environment: 'node' });
    expect(config.test?.browser).toBeUndefined();
    expect(config.plugins).toEqual([]);
  });

  it('treats only *.test.ts files as tests', () => {
    expect(createFunctionalTestConfig({ environment: 'node' }).test?.include).toEqual(['tests/functional/**/*.test.ts']);
  });

  it('keeps the shared defaults', () => {
    const { test } = createFunctionalTestConfig({ environment: 'node' });
    expect(test?.globals).toBe(true);
    expect(test?.watch).toBe(false);
  });
});

describe('createFunctionalTestConfig database option', () => {
  it('adds the PostgreSQL global setup', () => {
    expect(createFunctionalTestConfig({ environment: 'node', database: 'postgres' }).test?.globalSetup).toEqual([
      globalSetup,
    ]);
  });

  it('adds no global setup without it', () => {
    expect(createFunctionalTestConfig({ environment: 'node' }).test?.globalSetup).toBeUndefined();
  });
});
