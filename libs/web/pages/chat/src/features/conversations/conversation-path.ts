import { z } from 'zod';

const conversationId = z.uuid();

const withoutTrailingSlash = (path: string): string => (path.endsWith('/') ? path.slice(0, -1) : path);

/**
 * The conversation a page path opens (FR-008): `<basePath>/<conversation id>`; undefined for the base path itself
 * (a new chat) or any other path.
 */
export function conversationIdOf(basePath: string, path: string): string | undefined {
  const base = withoutTrailingSlash(basePath);
  if (!path.startsWith(`${base}/`)) {return undefined;}
  const parsed = conversationId.safeParse(withoutTrailingSlash(path.slice(base.length + 1)));
  return parsed.success ? parsed.data : undefined;
}

/** The page path of a conversation, or of a new chat when there is none. */
export function conversationPath(basePath: string, id: string | undefined): string {
  return id === undefined ? basePath : `${withoutTrailingSlash(basePath)}/${id}`;
}
