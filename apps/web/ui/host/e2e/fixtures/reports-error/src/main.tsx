import type { MicroFrontendModule } from 'federation-core';

// The test, not a timer, decides when the fatal error is reported
export const mount: MicroFrontendModule['mount'] = (container, props) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Report error';
  button.addEventListener('click', () => props.onError(new Error('reports-error: fatal')));
  container.replaceChildren(button);
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  container.replaceChildren();
};
