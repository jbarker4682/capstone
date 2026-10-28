import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';
import { dockerError, withDeadline } from './docker.ts';
import { ADMIN_URL_KEY } from './provided.ts';

// Pinned to a version every named managed service offers (spec 010 research R8)
const IMAGE = 'postgres:17.11-alpine';
// Long enough for a first image pull
const START_DEADLINE_MS = 120_000;

/** Vitest global setup (Vitest calls the named `setup` export): one PostgreSQL container per functional run. */
export async function setup(project: TestProject): Promise<() => Promise<void>> {
  // A fixed local password, not a secret: the container lives only for this run
  const starting = new PostgreSqlContainer(IMAGE).withUsername('test').withPassword('test').start();
  const container = await withDeadline(
    starting,
    START_DEADLINE_MS,
    `PostgreSQL test container did not start within ${START_DEADLINE_MS / 1000} s`,
  ).catch((error: unknown) => {
    throw dockerError(error);
  });
  project.provide(ADMIN_URL_KEY, container.getConnectionUri());
  return async () => {
    await container.stop();
  };
}
