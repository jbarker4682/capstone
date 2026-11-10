import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCKER_MISSING, dockerError, withDeadline } from '../docker.ts';

test('dockerError names Docker when Testcontainers finds no container runtime', () => {
  // The error Testcontainers 12 throws when no Docker socket answers
  const error = dockerError(new Error('Could not find a working container runtime strategy'));
  assert.ok(error instanceof Error);
  assert.equal(error.message, DOCKER_MISSING);
});

test('dockerError passes any other error through unchanged', () => {
  const original = new Error('image not found');
  assert.equal(dockerError(original), original);
});

test('withDeadline resolves with the value when the work finishes in time', async () => {
  assert.equal(await withDeadline(Promise.resolve(1), 1000, 'late'), 1);
});

test('withDeadline rejects with the message when the work takes too long', async () => {
  await assert.rejects(withDeadline(new Promise(() => undefined), 10, 'late'), { message: 'late' });
});
