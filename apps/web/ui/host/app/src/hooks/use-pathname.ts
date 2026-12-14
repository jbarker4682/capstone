import { useRouterState } from '@tanstack/react-router';

/**
 * Subscribes to the router's current location pathname.
 */
export function usePathname(): string {
  return useRouterState({
    select: (state) => state.location.pathname,
  });
}
