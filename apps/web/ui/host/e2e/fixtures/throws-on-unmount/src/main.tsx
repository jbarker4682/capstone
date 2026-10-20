import type { MicroFrontendModule } from 'federation-core';

export const mount: MicroFrontendModule['mount'] = (container) => {
  container.textContent = 'throws-on-unmount mounted';
};

export const unmount: MicroFrontendModule['unmount'] = () => {
  throw new Error('throws-on-unmount: unmount failed');
};
