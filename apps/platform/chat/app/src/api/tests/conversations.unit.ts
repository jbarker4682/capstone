import type { TurnRow } from 'platform-shared-chat-data';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { fixture, rowsOf, SEEDS } from '../../../tests/support/generated-data.ts';
import { oldestSnapshots, staleTurns } from '../conversations.ts';

const SNAPSHOT = '2026-11-14T12:00:00Z';

describe.each(SEEDS)('staleTurns and oldestSnapshots (seed %i)', (seed) => {
  const source = fixture(seed);
  const { options, random, kept, unkept } = source;
  const uuid = (): string => z.uuid().parse(generate(z.uuid(), { seed: source.seed() }));

  // A stored result of the dataset, read at `asOf`
  function result(dataset: string, asOf: string): TurnRow['results'][number] {
    const toolResult = { ...rowsOf(source, dataset, source.dataset(dataset)), asOf };
    return { resultId: toolResult.resultId, toolResult, fingerprint: '0'.repeat(64), asOf };
  }

  function turn(results: TurnRow['results'], status: TurnRow['status'] = 'answered'): TurnRow {
    return {
      id: uuid(),
      prompt: `${random.word()} ${random.word()}`,
      status,
      reason: null,
      sectionTitle: null,
      presentationPlan: null,
      messages: [],
      traceId: '0'.repeat(32),
      createdAt: '2026-11-14T08:00:00Z',
      results,
      events: [],
    };
  }

  it.each<[string, string, boolean]>([
    ['a change after the snapshot', '2026-11-14T12:00:00.5+00:00', true],
    ['a change before it', '2026-11-14T11:59:59Z', false],
    // The same instant written with another offset: a text comparison would call it later
    ['the same instant in another offset', '2026-11-14T13:00:00+01:00', false],
  ])('%s gives stale %s', (_label, changed, stale) => {
    const [view] = staleTurns([turn([result(kept, SNAPSHOT)])], new Map([[kept, changed]]), options);
    expect(view?.stale).toBe(stale);
  });

  it("judges a result by its own dataset's changes only", () => {
    const [view] = staleTurns([turn([result(unkept, SNAPSHOT)])], new Map([[kept, '2026-11-15T00:00:00Z']]), options);
    expect(view?.stale).toBe(false);
  });

  it('shows the newest snapshot time, and a turn with no results is never stale and has none', () => {
    const newest = '2026-11-14T12:30:00Z';
    const [read, failed] = staleTurns([turn([result(kept, SNAPSHOT), result(kept, newest)]), turn([], 'failed')], new Map([[kept, '2026-11-15T00:00:00Z']]), options);
    expect(read?.asOf).toBe(newest);
    expect(failed).toMatchObject({ status: 'failed', asOf: null, stale: false, messages: [] });
  });

  it('shows the newest snapshot as an instant, not as text: a later instant written with an earlier-reading offset', () => {
    // 07:30 at -05:00 is 12:30 UTC, after 12:00 UTC, though it reads as earlier text
    const newest = '2026-11-14T07:30:00-05:00';
    const [read] = staleTurns([turn([result(kept, SNAPSHOT), result(kept, newest)])], new Map(), options);
    expect(read?.asOf).toBe(newest);
  });

  it('still judges a result saved before a later field of the result contract, such as a column without its message key', () => {
    const saved = result(kept, SNAPSHOT);
    const stored = rowsOf(source, kept, source.dataset(kept));
    const columns = stored.columns.map(({ messageKey: _messageKey, ...column }) => column);
    const [view] = staleTurns([turn([{ ...saved, toolResult: { ...stored, asOf: SNAPSHOT, columns } }])], new Map([[kept, '2026-11-15T00:00:00Z']]), options);
    expect(view?.stale).toBe(true);
  });

  it('keeps the oldest snapshot per dataset, compared as instants', () => {
    const turns = [turn([result(kept, '2026-11-14T12:00:00Z'), result(unkept, '2026-11-14T09:00:00Z')]), turn([result(kept, '2026-11-14T12:30:00+01:00')])];
    // 12:30 at +01:00 is 11:30 UTC, older than 12:00 UTC
    expect(oldestSnapshots(turns)).toEqual(new Map([[kept, '2026-11-14T12:30:00+01:00'], [unkept, '2026-11-14T09:00:00Z']]));
  });
});
