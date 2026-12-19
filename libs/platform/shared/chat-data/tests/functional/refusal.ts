import { DatabaseQueryError } from 'platform-shared-postgres';

/** The database's refusal code; fails the test when the statement did not fail with a DatabaseQueryError. */
export async function refusalCode(promise: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof DatabaseQueryError)) {throw new Error('expected a DatabaseQueryError');}
  return error.code;
}
