import { round, labeledFinding, position, response } from '../../tests/mocks/round-records.mock.ts';
import { debateItems } from '../debate-items.ts';

describe('debateItems', () => {
  it('leaves out retracted findings and keeps each seat its latest position', () => {
    const rounds = [
      round(1, { findings: [labeledFinding('A1', 'A', 1), labeledFinding('B1', 'B', 1)], positions: [position('A', 1, 'Yes')] }),
      round(2, { positions: [position('A', 2, 'No', ['B1'])], responses: [response('A', 2, 'A1', 'retract')] }),
    ];
    const items = debateItems(rounds);
    expect(items.findings.map((one) => one.id)).toEqual(['B1']);
    expect(items.positions.map((one) => one.position)).toEqual(['No']);
    expect(items.responses).toHaveLength(1);
  });
});
