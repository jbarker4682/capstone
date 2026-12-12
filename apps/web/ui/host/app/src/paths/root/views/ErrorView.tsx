import type { ErrorComponentProps } from '@tanstack/react-router';

import { SiteError } from '../../../views/errors.tsx';

/**
 * Root-level error view displayed when the registry or sign-in startup fails.
 */
export function ErrorView({ error }: ErrorComponentProps) {
  return <SiteError error={error} />;
}
