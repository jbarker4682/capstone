import { ServiceProviderUnavailableError } from '../../index.ts';

describe('ServiceProviderUnavailableError', () => {
  it('sets its name and message', () => {
    const error = new ServiceProviderUnavailableError('down');

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: ServiceProviderUnavailableError.name,
      message: 'down',
    });
  });
});
