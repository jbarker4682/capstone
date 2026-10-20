import { Link } from '@tanstack/react-router';
import type { RegistryEntry } from 'federation-core';
import { useDocumentTitle } from './title.ts';

export function Home({ entries }: { entries: RegistryEntry[] }) {
  useDocumentTitle('Home');
  return (
    <>
      <h1>Micro-frontends</h1>
      <ul>
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link to={entry.path}>{entry.name}</Link>
            {entry.description && <p>{entry.description}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
