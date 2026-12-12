/**
 * Primitive value representable in JSON.
 */
export type JsonPrimitive = boolean | number | string | null;

/**
 * Read-only JSON object keyed by string.
 */
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

/**
 * Any value valid inside a parsed JSON document (such as `registry.json`).
 */
export type JsonValue = JsonPrimitive | JsonObject | readonly JsonValue[];

/**
 * Public key-value runtime configuration passed from `registry.json` into a micro-frontend.
 * Never contains secrets (spec 011 FR-021).
 */
export type BaseConfig = Readonly<Record<string, string>>;

/**
 * Informational map of shared library package names to host versions.
 * @example { react: '19.3.1' }
 */
export type SharedLibraries = Record<string, string>;

/**
 * Any browser pathname matched by the host router.
 */
export interface RoutePath {
  /**
   * Full current browser pathname (normalized without trailing slash).
   * @example '/capstone/chat/conversations/123'
   */
  path: string;
}

/**
 * Matched remote micro-frontend route combining its owned prefix and current pathname.
 */
export interface RemotePath extends RoutePath {
  /**
   * The path prefix owned by the remote micro-frontend; used as its inner router base.
   * @example '/capstone/chat'
   */
  basePath: string;
}

/**
 * Props the host passes to a remote micro-frontend's `mount`.
 */
export interface MountProps extends RemotePath {
  /**
   * The remote registration's `config` map; an empty object when the registration defines none.
   * @example { apiUrl: '/api/chat' }
   */
  config: BaseConfig;

  /**
   * Host navigation callback for links that leave `basePath` (also works within it).
   * @example props.navigate('/capstone/design-system-sample');
   */
  navigate(to: string): void;

  /**
   * Reports a fatal error so the host replaces the micro-frontend with its error view.
   * @example props.onError(new Error('chat-app: missing apiUrl'));
   */
  onError(error: Error): void;

  /**
   * Called when an API request answers `401` so the host ends the session.
   * Absent when the host has no sign-in enabled.
   */
  onUnauthorized?(): void;
}

/**
 * Contract a remote micro-frontend exposes as `./mount`.
 */
export interface MicroFrontendModule {
  /**
   * Starts the micro-frontend inside the host-provided container element.
   * @example module.mount(containerElement, mountProps);
   */
  mount(container: HTMLElement, props: MountProps): void;

  /**
   * Stops the micro-frontend and removes its DOM tree and styles from `container`.
   * @example module.unmount(containerElement);
   */
  unmount(container: HTMLElement): void;
}

/**
 * One remote micro-frontend registration declared in `registry.json`.
 */
export interface RemoteRegistration {
  /**
   * Unique kebab-case identifier used for remote naming, caching, and developer overrides.
   * @example 'chat'
   */
  id: string;

  /**
   * Base URL or same-origin path ending in `/` where the remote's `mf-manifest.json` is served.
   * @example '/capstone/apps/chat/1.0.0/'
   */
  location: string;

  /**
   * Human-readable tab label and document title for this remote micro-frontend.
   * @example 'Chat'
   */
  name: string;

  /**
   * URL prefix owned by this remote micro-frontend under `/capstone`.
   * @example '/capstone/chat'
   */
  path: string;

  /**
   * Public runtime settings passed to `mount` (e.g. `apiUrl`); never secrets (spec 011 FR-021).
   * @example { apiUrl: '/api/chat' }
   */
  config?: BaseConfig;

  /**
   * Optional short summary shown on the fallback home view.
   * @example 'Conversational workspace for financial data'
   */
  description?: string;
}

/**
 * The host's public sign-in option and option-specific settings (spec 014).
 * `kind` matches a key of the host's sign-in registry; only the selected
 * option reads `settings`.
 */
export interface RegistryAuth<TKind extends string = string, TSettings = JsonValue> {
  /**
   * Key naming which host sign-in option to activate.
   * @example 'cognito'
   */
  kind: TKind;

  /**
   * Public option-specific configuration validated by the selected sign-in option.
   * @example { apiUrl: '/api/chat' }
   */
  settings?: TSettings;
}

/**
 * Validated version-1 micro-frontend registry document served to the host at runtime.
 */
export interface Registry<TAuthKind extends string = string, TAuthSettings = JsonValue> {
  /**
   * Ordered list of registered remote micro-frontends shown in the workspace navigation.
   * @example [{ id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat/1.0.0/' }]
   */
  entries: RemoteRegistration[];

  /**
   * Informational map of shared library names to versions provided by the host.
   * @example { react: '19.3.1' }
   */
  shared: SharedLibraries;

  /**
   * Schema version literal for the registry document format.
   */
  version: 1;

  /**
   * Optional public sign-in configuration; when absent, the host falls back to its default option.
   * @example { kind: 'cognito', settings: { apiUrl: '/api/chat' } }
   */
  auth?: RegistryAuth<TAuthKind, TAuthSettings>;
}

/**
 * Map of remote registration ids to replacement remote base locations ending in `/`.
 */
export type Overrides = Record<string, string>;

/**
 * Result of parsing developer overrides from the query string layered over stored overrides.
 */
export interface ParsedOverrides {
  /**
   * Validated remote-id-to-location overrides ready to persist and apply.
   * @example { chat: 'http://localhost:4201/' }
   */
  overrides: Overrides;

  /**
   * Raw query values ignored because they did not match `<id>=<location ending in />`.
   * @example ['bad=no-slash']
   */
  rejected: string[];
}

/**
 * Registry document after applying developer overrides, paired with the list of overridden remote ids.
 */
export interface AppliedOverrides {
  /**
   * Remote ids whose `location` was replaced by a developer override.
   * @example ['chat']
   */
  applied: string[];

  /**
   * Registry document containing the effective locations to load.
   * @example { version: 1, shared: {}, entries: [] }
   */
  registry: Registry;
}

/**
 * Discriminated base for router URL resolution results.
 */
export interface BaseResolution<TRouteType extends string> {
  /**
   * Category of host route matched for the browser pathname.
   * @example 'remote'
   */
  routeType: TRouteType;
}

/**
 * Resolution matching the host's `/capstone` home route.
 */
export type HomeResolution = BaseResolution<'home'>;

/**
 * Resolution matching a registered remote micro-frontend under `/capstone`.
 */
export interface RemoteResolution extends BaseResolution<'remote'>, RemotePath {
  /**
   * Registered remote micro-frontend owning `basePath`.
   * @example { id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat/1.0.0/' }
   */
  remote: RemoteRegistration;
}

/**
 * Resolution indicating no registered route matched the requested pathname.
 */
export type NotFoundResolution = BaseResolution<'notFound'> & RoutePath;

/**
 * Outcome of matching a browser pathname against the registered remote micro-frontends.
 */
export type Resolution = HomeResolution | RemoteResolution | NotFoundResolution;
