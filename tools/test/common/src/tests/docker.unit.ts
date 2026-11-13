import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOCKER_MISSING, ensureDockerRunning, withDeadline } from '../docker.ts';

test('ensureDockerRunning names Docker when the runtime probe fails, whatever its message', async () => {
  const cause = new Error('connect ENOENT /var/run/docker.sock');
  await assert.rejects(
    ensureDockerRunning(() => Promise.reject(cause)),
    (error: unknown) => error instanceof Error && error.message === DOCKER_MISSING && error.cause === cause,
  );
});

test('ensureDockerRunning resolves when the runtime probe answers', async () => {
  await ensureDockerRunning(() => Promise.resolve({}));
});

test('ensureDockerRunning names Docker when the runtime probe never answers', async () => {
  await assert.rejects(ensureDockerRunning(() => new Promise(() => undefined), 10), { message: DOCKER_MISSING });
});

test('withDeadline resolves with the value when the work finishes in time', async () => {
  assert.equal(await withDeadline(Promise.resolve(1), 1000, 'late'), 1);
});

test('withDeadline rejects with the message when the work takes too long', async () => {
  await assert.rejects(withDeadline(new Promise(() => undefined), 10, 'late'), { message: 'late' });
});
