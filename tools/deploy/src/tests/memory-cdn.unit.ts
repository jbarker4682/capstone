import type { CdnStore, Edge, ObjectHeaders } from '../cdn-store.ts';

// An in-memory bucket and edge for the S3 command tests (not a test file itself: it has no tests)
export interface StoredObject {
  readonly body: string;
  readonly headers: ObjectHeaders;
}

export interface MemoryCdn {
  readonly objects: Map<string, StoredObject>;
  readonly writes: string[];
  readonly invalidations: (readonly string[])[];
  readonly store: CdnStore;
  readonly edge: Edge;
}

/** `served` decides what the edge returns for registry.json; by default the bucket's current copy. */
export function memoryCdn(served?: (objects: Map<string, StoredObject>) => { status: number; body: string }): MemoryCdn {
  const objects = new Map<string, StoredObject>();
  const writes: string[] = [];
  const invalidations: (readonly string[])[] = [];
  const store: CdnStore = {
    get: (key) => Promise.resolve(objects.get(key)?.body),
    exists: (key) => Promise.resolve(objects.has(key)),
    put: (key, body, headers) => {
      writes.push(`put ${key}`);
      objects.set(key, { body: typeof body === 'string' ? body : new TextDecoder().decode(body), headers });
      return Promise.resolve();
    },
    copy: (fromKey, toKey, headers) => {
      const source = objects.get(fromKey);
      if (source === undefined) {return Promise.reject(new Error(`NoSuchKey ${fromKey}`));}
      writes.push(`copy ${fromKey} ${toKey}`);
      objects.set(toKey, { body: source.body, headers });
      return Promise.resolve();
    },
    delete: (key) => {
      writes.push(`delete ${key}`);
      objects.delete(key);
      return Promise.resolve();
    },
  };
  const edge: Edge = {
    invalidate: (paths) => {
      invalidations.push(paths);
      return Promise.resolve();
    },
    fetch: (path) => {
      if (served !== undefined) {return Promise.resolve(served(objects));}
      const object = objects.get(path.slice(1));
      return Promise.resolve(object === undefined ? { status: 404, body: '' } : { status: 200, body: object.body });
    },
  };
  return { objects, writes, invalidations, store, edge };
}
