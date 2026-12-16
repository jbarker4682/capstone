import { ServiceProviderConfigError } from '../../index.ts';

describe('ServiceProviderConfigError', () => {
  it('sets its name, message, and invalid setting', () => {
    const error = new ServiceProviderConfigError('bad host', 'host');

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: ServiceProviderConfigError.name,
      message: 'bad host',
      setting: 'host',
    });
  });
});
