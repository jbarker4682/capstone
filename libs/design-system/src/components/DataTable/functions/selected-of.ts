import type { Selection } from 'react-aria-components';

// Single selection reports one key; react-aria's 'all' cannot happen in single mode, so it reads as none
export function selectedOf(keys: Selection): string | undefined {
  if (keys === 'all') {
    return undefined;
  }

  const [first] = keys;

  return first === undefined ? undefined : String(first);
}
