// Hand-written Standard Schema objects, so the tests prove generate works with any schema library's schemas, not
// only zod's. `accepts` stands in for the library's own checks, which JSON Schema may not state.

export type JsonSchema = Readonly<Record<string, unknown>>;

export function standardSchema(jsonSchema: JsonSchema, accepts: (value: unknown) => boolean = () => true) {
  return {
    '~standard': {
      version: 1,
      vendor: 'tests',
      validate: (value: unknown) => (accepts(value) ? { value } : { issues: [{ message: 'refused', path: [] }] }),
      jsonSchema: { input: () => jsonSchema, output: () => jsonSchema },
    },
  };
}

/** The seeds every generated case runs over; a failure names its seed, so it replays exactly. */
export const SEEDS: readonly number[] = Array.from({ length: 12 }, (_, index) => index + 1);
