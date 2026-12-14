import { PAGE_DESIGN_SYSTEM_ATTRIBUTE } from '../constants.ts';

export function subscribePageDesignSystem(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [PAGE_DESIGN_SYSTEM_ATTRIBUTE] });

  return () => observer.disconnect();
}
