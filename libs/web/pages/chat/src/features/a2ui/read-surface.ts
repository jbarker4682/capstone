import {
  a2uiServerMessage,
  catalogComponents,
  CHAT_CATALOG_ID,
  childrenOf,
  ROOT_COMPONENT_ID,
  type A2uiServerMessage,
  type CatalogComponent,
} from 'runtime-agnostic-chat-contracts';

/** One answer's components and data model, after every message passed validation. */
export interface Surface {
  readonly root: CatalogComponent;
  readonly components: ReadonlyMap<string, CatalogComponent>;
  readonly data: unknown;
}

// Keys that would reach Object.prototype through a plain object; a pointer naming one is refused, not followed
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A JSON Pointer's reference tokens (RFC 6901): `~1` is `/` and `~0` is `~`, decoded in that order. */
function tokens(pointer: string): string[] | undefined {
  if (pointer === '') {return [];}
  const parts = pointer.slice(1).split('/').map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
  return parts.some((part) => UNSAFE_KEYS.has(part)) ? undefined : parts;
}

/** The value at `pointer`, or undefined when any step is missing. */
export function valueAt(data: unknown, pointer: string): unknown {
  const path = tokens(pointer);
  if (path === undefined) {return undefined;}
  let current = data;
  for (const token of path) {
    if (Array.isArray(current)) {current = current[Number(token)];}
    else if (isRecord(current) && Object.hasOwn(current, token)) {current = current[token];}
    else {return undefined;}
  }
  return current;
}

// A2UI updateDataModel: a value replaces what is at the path, creating objects on the way; no value removes it
function withValue(data: unknown, path: readonly string[], value: unknown, remove: boolean): unknown {
  const [head, ...rest] = path;
  if (head === undefined) {return remove ? undefined : value;}
  const parent = isRecord(data) ? data : {};
  const others = Object.entries(parent).filter(([key]) => key !== head);
  const next = withValue(parent[head], rest, value, remove);
  return Object.fromEntries(next === undefined ? others : [...others, [head, next]]);
}

// A component has one place in the tree: each child is reached once from root, through every entry's children part,
// so a component two layouts list is refused, and a cycle (which the catalog schema does not check) can't recurse
// forever
function reachable(components: ReadonlyMap<string, CatalogComponent>): boolean {
  const seen = new Set<string>();
  const visit = (id: string): boolean => {
    if (seen.has(id)) {return false;}
    seen.add(id);
    const component = components.get(id);
    if (component === undefined) {return false;}
    return childrenOf(component).every(visit);
  };
  return visit(ROOT_COMPONENT_ID);
}

/**
 * The surface the messages describe, or undefined when any message fails its schema, names another catalog or
 * surface, or leaves components that fail the catalog (FR-004): an invalid answer renders nothing.
 */
export function readSurface(messages: readonly unknown[]): Surface | undefined {
  const parsed: A2uiServerMessage[] = [];
  for (const message of messages) {
    const result = a2uiServerMessage.safeParse(message);
    if (!result.success) {return undefined;}
    parsed.push(result.data);
  }
  const [first] = parsed;
  if (first === undefined || !('createSurface' in first) || first.createSurface.catalogId !== CHAT_CATALOG_ID) {return undefined;}
  const surfaceId = first.createSurface.surfaceId;
  const components = new Map<string, unknown>();
  let data: unknown = {};
  for (const message of parsed.slice(1)) {
    if ('createSurface' in message || 'deleteSurface' in message) {return undefined;}
    if ('updateComponents' in message) {
      if (message.updateComponents.surfaceId !== surfaceId) {return undefined;}
      for (const component of message.updateComponents.components) {components.set(component.id, component);}
      continue;
    }
    const { surfaceId: target, path = '', value } = message.updateDataModel;
    const at = tokens(path);
    if (target !== surfaceId || at === undefined) {return undefined;}
    data = withValue(data, at, value, value === undefined) ?? {};
  }
  const checked = catalogComponents.safeParse([...components.values()]);
  if (!checked.success) {return undefined;}
  const byId = new Map(checked.data.map((component) => [component.id, component]));
  const root = byId.get(ROOT_COMPONENT_ID);
  if (root === undefined || !reachable(byId)) {return undefined;}
  return { root, components: byId, data };
}
