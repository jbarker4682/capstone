import { DEMO_AUDITOR_USER_ID, DEMO_CEO_USER_ID, DEMO_MANAGER_USER_ID, LOCAL_USER_ID } from 'platform-shared-iam-data';

/** One sample expense's description and its category, a `fin.categories` label. */
interface SampleItem {
  readonly description: string;
  readonly category: string;
}

/** One persona's sample expenses: how many, the descriptions with their categories, and the amount range. */
export interface SampleSet {
  readonly count: number;
  /** Taken in turn, one per row. */
  readonly items: readonly SampleItem[];
  /** The smallest amount, in cents. */
  readonly minCents: number;
  /** The amounts stay below it, in cents: the largest is `maxCents - 1`. */
  readonly maxCents: number;
}

/** A user the job seeds and resets sample expenses for. */
export interface Persona {
  /** The user's id in iam, from iam's `ids.ts`; the install test checks the profile's login is this entry's key. */
  readonly userId: string;
  /** None for a persona who owns no expenses (the Auditor). */
  readonly samples?: SampleSet;
  /** Whether `reset` without `--persona` resets this persona. */
  readonly resetByDefault: boolean;
}

/**
 * The persona registry, keyed by login (spec 014 T007): the one list of personas in code. The persona login type, the
 * `--persona` refusal and the usage line are derived from it. `local.developer`'s set is the rows the job seeded before
 * spec 014, which the e2e suites and the README rely on; the demo personas' sets differ in every user-visible field.
 */
export const PERSONAS = {
  'local.developer': {
    userId: LOCAL_USER_ID,
    samples: {
      count: 60,
      items: [
        { description: 'Groceries', category: 'Food' },
        { description: 'Bus pass', category: 'Transport' },
        { description: 'Rent share', category: 'Housing' },
        { description: 'Electricity bill', category: 'Utilities' },
        { description: 'Cinema tickets', category: 'Entertainment' },
        { description: 'Pharmacy', category: 'Health' },
        { description: 'Gift', category: 'Other' },
      ],
      minCents: 100,
      maxCents: 20_000,
    },
    resetByDefault: false,
  },
  'avery.collins': {
    userId: DEMO_CEO_USER_ID,
    samples: {
      count: 40,
      items: [
        { description: 'Client dinner', category: 'Food' },
        { description: 'Flight to Chicago', category: 'Transport' },
        { description: 'Hotel stay', category: 'Housing' },
        { description: 'Mobile phone plan', category: 'Utilities' },
        { description: 'Client theater tickets', category: 'Entertainment' },
        { description: 'Executive health check', category: 'Health' },
        { description: 'Charity gala table', category: 'Other' },
      ],
      minCents: 2_500,
      maxCents: 150_000,
    },
    resetByDefault: true,
  },
  'jordan.patel': {
    userId: DEMO_MANAGER_USER_ID,
    samples: {
      count: 50,
      items: [
        { description: 'Team lunch', category: 'Food' },
        { description: 'Courier delivery', category: 'Transport' },
        { description: 'Office rent share', category: 'Housing' },
        { description: 'Software subscription', category: 'Utilities' },
        { description: 'Team bowling night', category: 'Entertainment' },
        { description: 'First aid kit', category: 'Health' },
        { description: 'Office supplies', category: 'Other' },
      ],
      minCents: 500,
      maxCents: 40_000,
    },
    resetByDefault: true,
  },
  'riley.morgan': {
    userId: DEMO_AUDITOR_USER_ID,
    resetByDefault: false,
  },
} satisfies Readonly<Record<string, Persona>>;

export type PersonaLogin = keyof typeof PERSONAS;

export function isPersonaLogin(value: string): value is PersonaLogin {
  return Object.hasOwn(PERSONAS, value);
}

/** Every persona's login, in registry order. */
export const PERSONA_LOGINS: readonly PersonaLogin[] = Object.keys(PERSONAS).filter(isPersonaLogin);

/** The persona for a login, typed as the registry's entry type. */
export function personaOf(login: PersonaLogin): Persona {
  return PERSONAS[login];
}
