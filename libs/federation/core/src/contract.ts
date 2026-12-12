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
