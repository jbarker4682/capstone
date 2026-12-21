import { type BwsRun, readToolSecret, TOOLING_PROJECT } from 'tools-secrets';
import type { ApiReviewAdapter } from '../types.ts';

type KeyRead =
  | {
      /**
       * The key was read.
       * @example true
       */
      readonly ok: true;
      /**
       * The key, sent only as a header.
       * @example 'xai-key'
       */
      readonly key: string;
    }
  | {
      /**
       * The key was not read.
       * @example false
       */
      readonly ok: false;
      /**
       * Why it was not read, never a value.
       * @example 'API key not readable: bws secret list exited 1: Error: unauthorized'
       */
      readonly problem: string;
    };

// The key comes from the developer's Bitwarden tooling project, read with bws inside this process (tools-secrets,
// ADR 0089): never from a file or from this process's own environment, and it is only ever sent as a header. A
// problem says why it could not be read (a setting not set, bws failing, the key missing or empty), never a value.
export async function readApiKey(adapter: ApiReviewAdapter, io: { env: NodeJS.ProcessEnv; bws: BwsRun }): Promise<KeyRead> {
  try {
    return { ok: true, key: await readToolSecret(adapter.keyName, TOOLING_PROJECT, { env: io.env, run: io.bws }) };
  } catch (error) {
    return { ok: false, problem: `API key not readable: ${error instanceof Error ? error.message : String(error)}` };
  }
}
