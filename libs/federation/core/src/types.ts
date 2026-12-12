/**
 * Props the host passes to a micro-frontend's `mount`.
 */
export interface MountProps {
  /**
   * The path prefix owned by the micro-frontend; used as its inner router base.
   *
   * @example
   * '/capstone/chat'
   */
  basePath: string;

  /**
   * The registry entry's `config` map; an empty object when the entry defines none.
   *
   * @example
   * { apiUrl: '/api/chat' }
   */
  config: Readonly<Record<string, string>>;

  /**
   * The full current browser pathname at mount time.
   *
   * @example
   * '/capstone/chat/conversations/123'
   */
  path: string;

  /**
   * Host navigation callback for links that leave `basePath` (also works within it).
   *
   * @example
   * props.navigate('/capstone/design-system-sample');
   */
  navigate(to: string): void;

  /**
   * Reports a fatal error so the host replaces the micro-frontend with its error view.
   *
   * @example
   * props.onError(new Error('chat-app: missing apiUrl'));
   */
  onError(error: unknown): void;

  /**
   * Called when an API request answers `401` so the host ends the session. Absent when the host
   * has no sign-in enabled.
   *
   * @example
   * props.onUnauthorized?.();
   */
  onUnauthorized?(): void;
}

/**
 * Contract a micro-frontend exposes as `./mount`.
 */
export interface MicroFrontendModule {
  /**
   * Starts the micro-frontend inside the host-provided container element.
   *
   * @example
   * module.mount(containerElement, mountProps);
   */
  mount(container: HTMLElement, props: MountProps): void;

  /**
   * Stops the micro-frontend and removes its DOM tree and styles from `container`.
   *
   * @example
   * module.unmount(containerElement);
   */
  unmount(container: HTMLElement): void;
}

/**
 * One micro-frontend registered in `registry.json`.
 */
export interface RegistryEntry {
  /**
   * Unique kebab-case identifier used for remote naming, caching, and developer overrides.
   *
   * @example
   * 'chat'
   */
  id: string;

  /**
   * Base URL or same-origin path ending in `/` where the remote's `mf-manifest.json` is served.
   *
   * @example
   * '/capstone/apps/chat/1.0.0/'
   */
  location: string;

  /**
   * Human-readable tab label and document title for this micro-frontend.
   *
   * @example
   * 'Chat'
   */
  name: string;

  /**
   * URL prefix owned by this micro-frontend under `/capstone`.
   *
   * @example
   * '/capstone/chat'
   */
  path: string;

  /**
   * Public runtime settings passed to `mount` (e.g. `apiUrl`); never secrets (spec 011 FR-021).
   *
   * @example
   * { apiUrl: '/api/chat' }
   */
  config?: Readonly<Record<string, string>>;

  /**
   * Optional short summary shown on the fallback home view.
   *
   * @example
   * 'Conversational workspace for financial data'
   */
  description?: string;
}

/**
 * The host's public sign-in option and option-specific settings (spec 014). `kind` matches a key
 * of the host's sign-in registry; only the selected option reads `settings`.
 */
export interface RegistryAuth {
  /**
   * Key naming which host sign-in option to activate.
   *
   * @example
   * 'cognito'
   */
  kind: string;

  /**
   * Public option-specific configuration validated by the selected sign-in option.
   *
   * @example
   * { apiUrl: '/api/chat' }
   */
  settings?: unknown;
}

/**
 * Validated version-1 micro-frontend registry document served to the host at runtime.
 */
export interface Registry {
  /**
   * Ordered list of registered micro-frontends shown in the workspace navigation.
   *
   * @example
   * [{ id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat/1.0.0/' }]
   */
  entries: RegistryEntry[];

  /**
   * Informational map of shared library names to versions provided by the host.
   *
   * @example
   * { react: '19.3.1' }
   */
  shared: Record<string, string>;

  /**
   * Schema version literal for the registry document format.
   *
   * @example
   * 1
   */
  version: 1;

  /**
   * Optional public sign-in configuration; when absent, the host falls back to its default option.
   *
   * @example
   * { kind: 'cognito', settings: { apiUrl: '/api/chat' } }
   */
  auth?: RegistryAuth;
}

/**
 * Map of micro-frontend entry ids to replacement remote base locations ending in `/`.
 */
export type Overrides = Record<string, string>;

/**
 * Result of parsing developer overrides from the query string layered over stored overrides.
 */
export interface ParsedOverrides {
  /**
   * Validated entry-id-to-location overrides ready to persist and apply.
   *
   * @example
   * { chat: 'http://localhost:4201/' }
   */
  overrides: Overrides;

  /**
   * Raw query values ignored because they did not match `<id>=<location ending in />`.
   *
   * @example
   * ['bad=no-slash']
   */
  rejected: string[];
}

/**
 * Registry document after applying developer overrides, paired with the list of overridden entry ids.
 */
export interface AppliedOverrides {
  /**
   * Entry ids whose `location` was replaced by a developer override.
   *
   * @example
   * ['chat']
   */
  applied: string[];

  /**
   * Registry document containing the effective locations to load.
   *
   * @example
   * { version: 1, shared: {}, entries: [] }
   */
  registry: Registry;
}

/**
 * Outcome of matching a browser pathname against the registered micro-frontend entries.
 */
export type Resolution =
  | { kind: 'home' }
  | { basePath: string; entry: RegistryEntry; kind: 'entry'; path: string }
  | { kind: 'notFound'; path: string };
