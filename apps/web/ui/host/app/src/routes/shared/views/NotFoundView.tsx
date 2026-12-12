import { Link } from '@tanstack/react-router';
import { Page } from 'design-system';
import { SITE_ROOT } from 'federation-core';

import { useDocumentTitle } from '../../../hooks/use-document-title.ts';

/**
 * Router-wide fallback view shown when a pathname matches no registered remote micro-frontend.
 */
export function NotFoundView() {
  useDocumentTitle('Page not found');

  return (
    <Page>
      <h1>Page not found</h1>
      <p>
        <Link to={SITE_ROOT}>Go to home</Link>
      </p>
    </Page>
  );
}
