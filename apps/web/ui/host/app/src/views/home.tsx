import { Link } from '@tanstack/react-router';
import { Page } from 'design-system';
import type { RemoteRegistration } from 'federation-core';
import { targetLink } from './target-link.ts';
import { useDocumentTitle } from '../hooks/use-document-title.ts';

export function Home({ entries }: { entries: RemoteRegistration[] }) {
  useDocumentTitle('Home');
  return (
    <Page>
      <h1>Micro-frontends</h1>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link to={entry.path} style={targetLink}>
              {entry.name}
            </Link>
            {entry.description && <p>{entry.description}</p>}
          </li>
        ))}
      </ul>
    </Page>
  );
}
