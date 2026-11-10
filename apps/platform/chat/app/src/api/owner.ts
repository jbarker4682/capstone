import type { IncomingMessage } from 'node:http';

export type OwnerOf = (request: IncomingMessage) => string;

/** The one place a request gets its owner: the `OWNER_ID` setting until the login spec replaces this (FR-016). */
export function ownerFromSetting(ownerId: string): OwnerOf {
  return () => ownerId;
}
