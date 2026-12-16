import { ServiceProviderResponseError } from '../../index.ts';

describe('ServiceProviderResponseError', () => {
  it('sets its name, message, and status', () => {
    const error = new ServiceProviderResponseError('bad', 503);

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: ServiceProviderResponseError.name,
      message: 'bad',
      status: 503,
    });
  });
});
