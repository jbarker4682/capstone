import { createInstance } from '@module-federation/runtime';

import { HOST_SHARED } from '../constants.ts';
import type { Federation } from '../types.ts';

/**
 * Creates the host's Module Federation runtime instance with the shared singleton libraries
 * micro-frontends declare as peers.
 */
export function createFederation(): Federation {
  return createInstance({
    name: 'host',
    remotes: [],
    shared: HOST_SHARED,
  });
}
