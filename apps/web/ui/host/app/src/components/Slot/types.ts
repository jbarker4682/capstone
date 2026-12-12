import type { MicroFrontendModule, MountProps } from 'federation-core';

/**
 * Props accepted by `Slot` to mount one remote micro-frontend inside its own isolated container.
 * Shared boundary fields are derived from `MountProps` to keep a single source of truth.
 */
export interface SlotProps extends Pick<MountProps, 'basePath' | 'config' | 'path' | 'onUnauthorized'> {
  /**
   * Loaded remote micro-frontend module exposing `mount` and `unmount`.
   * @example { mount: (el, props) => {}, unmount: (el) => {} }
   */
  module: MicroFrontendModule;

  /**
   * Human-readable remote display name used in unmount error logs and diagnostics.
   * @example 'Chat'
   */
  name: string;
}
