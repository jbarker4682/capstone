// Wrong module shape on purpose: no unmount, as a bundle built against another contract might arrive
export function mount(container: Element): void {
  container.textContent = 'no-unmount mounted';
}
