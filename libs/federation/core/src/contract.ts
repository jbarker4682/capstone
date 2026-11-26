/** Props the host passes to a micro-frontend's `mount`. */
export interface MountProps {
  /** The path the micro-frontend owns, e.g. "/capstone/chat"; use it as the router base. */
  basePath: string;
  /** The full current path at mount time. */
  path: string;
  /** Host navigation: use for links that leave `basePath` (works within it too). */
  navigate(to: string): void;
  /** Report a fatal error; the host replaces the micro-frontend with its error view. */
  onError(error: unknown): void;
  /** The registry entry's `config`; an empty object when the entry has none. */
  config: Readonly<Record<string, string>>;
  /** The session ended (an API call answered `401`); the host signs out. Absent when the host has no sign-in. */
  onUnauthorized?(): void;
}

/** What a micro-frontend exposes as `./mount`. */
export interface MicroFrontendModule {
  mount(container: HTMLElement, props: MountProps): void;
  unmount(container: HTMLElement): void;
}
