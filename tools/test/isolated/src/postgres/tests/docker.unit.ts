import { DOCKER_MISSING, dockerError, withDeadline } from '../docker.ts';

describe('dockerError', () => {
  it('names Docker when Testcontainers finds no container runtime', () => {
    // The error Testcontainers 12 throws when no Docker socket answers
    const error = dockerError(new Error('Could not find a working container runtime strategy'));
    expect(error).toBeInstanceOf(Error);
    expect(error).toHaveProperty('message', DOCKER_MISSING);
  });

  it('passes any other error through unchanged', () => {
    const original = new Error('image not found');
    expect(dockerError(original)).toBe(original);
  });
});

describe('withDeadline', () => {
  it('resolves with the value when the work finishes in time', async () => {
    await expect(withDeadline(Promise.resolve(1), 1000, 'late')).resolves.toBe(1);
  });

  it('rejects with the message when the work takes too long', async () => {
    await expect(withDeadline(new Promise(() => undefined), 10, 'late')).rejects.toThrow('late');
  });
});
