import { DatabaseQueryError } from 'platform-shared-postgres';
import { randomSource } from 'tools-test-isolated/generate';
import { RequestContextError } from '../../context.ts';
import { NotFoundError, QueryRefusedError, type RefusalReason } from '../errors.ts';
import { failureFields } from '../failure-fields.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];
const REASONS: readonly RefusalReason[] = ['malformed-query', 'unknown-dataset', 'unknown-column', 'malformed-value', 'action-rule'];

describe.each(SEEDS)('failureFields (seed %i)', (seed) => {
  const random = randomSource(seed);
  // A value a caller sent, which a driver's message may quote and a log line must not
  const value = `${random.word()} ${random.word()}`;
  const dataset = random.key();

  it('keeps a failed query’s SQLSTATE and constraint, never its message', () => {
    const error = new DatabaseQueryError(`duplicate key value (${value})`, 'postgres://app@db:5432/demo', {
      code: random.pick(['23505', '23514', '23503']),
      constraint: `${dataset}_${random.key()}`,
    });

    const fields = failureFields(error);

    expect(fields).toEqual({ errorName: error.name, errorCode: error.code, constraintName: error.constraint });
    expect(JSON.stringify(fields)).not.toContain(value);
  });

  it('gives null for the code and constraint a failed query did not report', () => {
    expect(failureFields(new DatabaseQueryError(value, 'postgres://app@db:5432/demo'))).toEqual({ errorName: 'DatabaseQueryError', errorCode: null, constraintName: null });
  });

  it('keeps a refusal’s fixed reason as its code, never its detail', () => {
    const error = new QueryRefusedError(dataset, `values.${random.key()}`, random.pick(REASONS), `${random.key()} ${value}`);

    const fields = failureFields(error);

    expect(fields).toEqual({ errorName: error.name, errorCode: error.reason, constraintName: null });
    expect(JSON.stringify(fields)).not.toContain(value);
  });

  it.each([
    ['RequestContextError', () => new RequestContextError('userId', value)],
    ['NotFoundError', () => new NotFoundError(dataset)],
    ['TypeError', () => new TypeError(value)],
  ])('names a %s by its class only', (name, make) => {
    expect(failureFields(make())).toEqual({ errorName: name, errorCode: null, constraintName: null });
  });

  it('names a thrown value that is not an Error as unknown', () => {
    expect(failureFields(value)).toEqual({ errorName: 'unknown', errorCode: null, constraintName: null });
  });
});
