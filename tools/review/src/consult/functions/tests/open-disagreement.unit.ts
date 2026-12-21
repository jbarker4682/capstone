import { round, labeledFinding, response, position } from '../../tests/mocks/round-records.mock.ts';
import { openDisagreement } from '../open-disagreement.ts';

describe('openDisagreement', () => {
  it('is true only while a finding or a latest position is disputed', () => {
    const disputed = [round(1, { findings: [labeledFinding('A1', 'A', 1)] }), round(2, { responses: [response('B', 2, 'A1', 'disagree')] })];
    expect(openDisagreement(disputed)).toBe(true);
    const settled = [...disputed, round(3, { responses: [response('B', 3, 'A1', 'agree')] })];
    expect(openDisagreement(settled)).toBe(false);
    const disputedPosition = [round(1, { positions: [position('A', 1, 'Yes')] }), round(2, { responses: [response('C', 2, 'A:Q1', 'disagree')] })];
    expect(openDisagreement(disputedPosition)).toBe(true);
  });
});
