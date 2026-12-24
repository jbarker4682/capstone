import { useCallback, useState, type RefCallback } from 'react';

/**
 * Whether an element's content is wider or taller than its box, kept current: a ref callback for the element, and
 * true while its content overflows. A box that scrolls and holds no control needs a tab stop of its own while it
 * overflows, so a keyboard can scroll it (axe scrollable-region-focusable), and none while it fits.
 */
export function useOverflow(): [RefCallback<HTMLElement>, boolean] {
  const [overflows, setOverflows] = useState(false);
  const ref = useCallback((element: HTMLElement | null) => {
    if (element === null) {return undefined;}
    const check = () => setOverflows(element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight);
    check();
    // The box resizes with the window and the panel beside it; its first child as well, since a child that grows
    // inside a scrolling box leaves the box's own size as it was
    const resizes = new ResizeObserver(check);
    resizes.observe(element);
    if (element.firstElementChild !== null) {resizes.observe(element.firstElementChild);}
    // Content that changes after the first render, such as a Form's error text or an action's new rows
    const mutations = new MutationObserver(check);
    mutations.observe(element, { subtree: true, childList: true, characterData: true });
    return () => {
      resizes.disconnect();
      mutations.disconnect();
    };
  }, []);
  return [ref, overflows];
}
