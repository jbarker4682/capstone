import { ModelConfigError, ModelResponseError, ModelTimeoutError, ModelUnavailableError } from '../index.ts';

describe('model errors', () => {
  it('each is an Error named after its class', () => {
    for (const error of [new ModelConfigError('bad', 'host'), new ModelUnavailableError('down'), new ModelResponseError('bad', 500), new ModelTimeoutError('slow')]) {
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe(error.constructor.name);
    }
  });

  it('a config error names its setting', () => {
    expect(new ModelConfigError('bad', 'host')).toMatchObject({ message: 'bad', setting: 'host' });
  });

  it('a response error carries its status', () => {
    expect(new ModelResponseError('bad', 503)).toMatchObject({ message: 'bad', status: 503 });
  });
});
