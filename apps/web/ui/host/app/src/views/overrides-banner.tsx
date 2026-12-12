import { Button } from 'design-system';
import { clearOverrides } from '../functions/overrides.ts';

export interface ActiveOverride {
  id: string;
  location: string;
}

/** Marks overridden entries so a developer never mistakes them for the live version. */
export function OverridesBanner({ overrides }: { overrides: ActiveOverride[] }) {
  if (overrides.length === 0) return null;
  return (
    <aside aria-label="Developer overrides">
      <ul>
        {overrides.map(({ id, location }) => (
          <li key={id}>
            Override active: {id} → {location}
          </li>
        ))}
      </ul>
      <Button onPress={clearOverrides}>Clear</Button>
    </aside>
  );
}
