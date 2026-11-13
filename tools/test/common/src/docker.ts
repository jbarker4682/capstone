import { getContainerRuntimeClient } from 'testcontainers';

export const DOCKER_MISSING = 'Docker is not running or not reachable: start Docker Desktop and run the tests again.';

// Long enough for a slow socket, short enough that a wedged daemon cannot hang the run
const PROBE_DEADLINE_MS = 30_000;

/** Rejects with `message` if `work` has not settled within `ms`, so a wedged daemon cannot hang the run. */
export async function withDeadline<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fails with `DOCKER_MISSING` when Testcontainers cannot reach a container runtime. The step that failed is the
 * signal, not the error's text, which Testcontainers does not promise to keep (#80); its own runtime detection
 * (DOCKER_HOST, rootless, sockets) stays in charge. The original error is kept as `cause`.
 */
export async function ensureDockerRunning(
  probe: () => Promise<unknown> = getContainerRuntimeClient,
  ms: number = PROBE_DEADLINE_MS,
): Promise<void> {
  try {
    await withDeadline(probe(), ms, 'the container runtime did not answer');
  } catch (cause) {
    throw new Error(DOCKER_MISSING, { cause });
  }
}
