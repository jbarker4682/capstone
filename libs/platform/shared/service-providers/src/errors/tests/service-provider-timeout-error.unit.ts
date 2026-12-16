import { ServiceProviderTimeoutError } from '../../index.ts';

describe('ServiceProviderTimeoutError', () => {
  it('sets its name and message', () => {
    const error = new ServiceProviderTimeoutError('slow');

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: ServiceProviderTimeoutError.name,
      message: 'slow',
    });
  });
});
