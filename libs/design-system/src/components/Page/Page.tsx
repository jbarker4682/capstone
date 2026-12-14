import { useStyles } from '../../hooks/use-styles.ts';
import { PAGE_CSS } from './styles.ts';
import type { PageProps } from './types.ts';

// Keeps line lengths readable on wide screens; narrower screens use the full width with the same padding. The
// padding above and below is the space the host's main used to give every page (micro-frontend contract, #325)
export function Page({ children }: PageProps) {
  useStyles('page', PAGE_CSS);

  return <div className="ds-page">{children}</div>;
}
