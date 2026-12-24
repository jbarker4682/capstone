import { response } from '../../tests/mocks/round-records.mock.ts';
import type { LabeledResponse, Group } from '../../types.ts';
import { latestResponses } from '../latest-responses.ts';
import { standing } from '../standing.ts';

describe('standing', () => {
  const cases: [string, LabeledResponse[], Group][] = [
    ['no other seat responded', [], 'Single-model catch'],
    ['another seat agreed and none objected', [response('B', 2, 'A1', 'agree')], 'Consensus'],
    ['another seat saw a tradeoff', [response('B', 2, 'A1', 'agree'), response('C', 2, 'A1', 'tradeoff')], 'Tradeoff'],
    ['another seat disagreed', [response('B', 2, 'A1', 'agree'), response('C', 2, 'A1', 'disagree')], 'Open disagreement'],
    ['the author retracted it', [response('B', 2, 'A1', 'disagree'), response('A', 3, 'A1', 'retract')], 'Retracted'],
    ['a later agreement replaced a disagreement', [response('C', 2, 'A1', 'disagree'), response('C', 3, 'A1', 'agree')], 'Consensus'],
  ];

  it.each(cases)('puts an item in its group when %s', (_case, responses, group) => {
    expect(standing('A1', 'A', latestResponses(responses)).group).toBe(group);
  });
});
