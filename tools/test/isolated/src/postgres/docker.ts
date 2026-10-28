export const DOCKER_MISSING = 'Docker is not running or not reachable: start Docker Desktop and run the tests again.';

// Testcontainers throws this when no Docker socket answers (testcontainers/build/container-runtime/clients/client.js)
const NO_RUNTIME = 'Could not find a working container runtime strategy';

/** Turns Testcontainers' "no container runtime" failure into one message that names Docker. */
export function dockerError(error: unknown): unknown {
  return error instanceof Error && error.message.includes(NO_RUNTIME) ? new Error(DOCKER_MISSING) : error;
}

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
