import type { MicroFrontendModule } from 'federation-core';

declare global {
  interface Window {
    /** Containers this fixture was asked to unmount; the failure tests check the host cleans up after a failed mount. */
    __throwsOnMountUnmounts?: number;
  }
}

export const mount: MicroFrontendModule['mount'] = (container) => {
  // Half set up before failing, so the host's cleanup has something to remove
  container.textContent = 'throws-on-mount partly mounted';
  throw new Error('throws-on-mount: mount failed');
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  window.__throwsOnMountUnmounts = (window.__throwsOnMountUnmounts ?? 0) + 1;
  container.replaceChildren();
};
