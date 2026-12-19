import type { AttemptSummary } from '../../vendors/api-attempt.ts';
import type { LabeledFinding, LabeledPosition, LabeledResponse, RoundRecord } from '../record.ts';
import { debateItems, latestResponses, openDisagreement, renderSynthesis, standing, type Group } from '../synthesize.ts';

function finding(id: string, label: string, round: number, change: Partial<LabeledFinding> = {}): LabeledFinding {
  return {
    id,
    label,
    round,
    finding_kind: 'defect',
    severity: 'medium',
    title: `Finding ${id}`,
    body: `Body of ${id}.`,
    file: 'brief.md',
    line_start: 1,
    line_end: 1,
    quote: 'brief',
    secondary_anchor: null,
    searched_files: [],
    confidence: 0.5,
    recommendation: `Fix ${id}.`,
    ...change,
  };
}

function position(label: string, round: number, text: string, changedBy: string[] = []): LabeledPosition {
  return { id: `${label}:Q1`, label, round, question_id: 'Q1', position: text, reasons: `Reasons for ${text}`, confidence: 0.6, citations: [], changed_by: changedBy };
}

function response(label: string, round: number, itemId: string, stance: LabeledResponse['stance']): LabeledResponse {
  return { label, round, item_id: itemId, stance, reason: `${label} says ${stance}.`, anchor: stance === 'retract' ? { file: 'brief.md', line_start: 1, line_end: 1, quote: 'brief' } : null };
}

// One attempt that took `seconds`.
function tried(seat: string, seconds: number): AttemptSummary[] {
  return [{ attempt: 1, folder: `raw/round-1/${seat}/attempt-1`, seconds }];
}

function round(number: number, change: Partial<RoundRecord> = {}): RoundRecord {
  return {
    consult: 'Sample',
    mode: 'consult',
    round: number,
    commit: 'c'.repeat(40),
    started: `2026-11-06T0${number}:00:00.000Z`,
    finished: `2026-11-06T0${number}:10:00.000Z`,
    files: { 'brief.md': 'h' },
    labels: { A: 'Grok', B: 'Gemini', C: 'Claude' },
    seats: [
      { label: 'A', seat: 'Grok', requested_model: 'grok-4.7', model: 'grok-4.7', effort: 'high', attempts: tried('grok', 600), seconds: 600, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
      { label: 'B', seat: 'Gemini', requested_model: 'gemini-4-argon', model: 'gemini-4-argon', effort: 'high', attempts: tried('gemini', 300), seconds: 300, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
      { label: 'C', seat: 'Claude', requested_model: 'claude-opus-5-5', model: 'claude-opus-5-5', effort: 'high', attempts: tried('claude', 200), seconds: 200, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
    ],
    summaries: [],
    findings: [],
    positions: [],
    responses: [],
    missing_context: [],
    needs_experiment: [],
    rejected: [],
    notes: [],
    ...change,
  };
}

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

describe('openDisagreement', () => {
  it('is true only while a finding or a latest position is disputed', () => {
    const disputed = [round(1, { findings: [finding('A1', 'A', 1)] }), round(2, { responses: [response('B', 2, 'A1', 'disagree')] })];
    expect(openDisagreement(disputed)).toBe(true);
    const settled = [...disputed, round(3, { responses: [response('B', 3, 'A1', 'agree')] })];
    expect(openDisagreement(settled)).toBe(false);
    const disputedPosition = [round(1, { positions: [position('A', 1, 'Yes')] }), round(2, { responses: [response('C', 2, 'A:Q1', 'disagree')] })];
    expect(openDisagreement(disputedPosition)).toBe(true);
  });
});

describe('debateItems', () => {
  it('leaves out retracted findings and keeps each seat its latest position', () => {
    const rounds = [
      round(1, { findings: [finding('A1', 'A', 1), finding('B1', 'B', 1)], positions: [position('A', 1, 'Yes')] }),
      round(2, { positions: [position('A', 2, 'No', ['B1'])], responses: [response('A', 2, 'A1', 'retract')] }),
    ];
    const items = debateItems(rounds);
    expect(items.findings.map((one) => one.id)).toEqual(['B1']);
    expect(items.positions.map((one) => one.position)).toEqual(['No']);
    expect(items.responses).toHaveLength(1);
  });
});

describe('renderSynthesis', () => {
  const rounds = [
    round(1, {
      summaries: [{ label: 'A', summary: 'Grok summary.' }],
      findings: [finding('A1', 'A', 1, { severity: 'low' }), finding('B1', 'B', 1, { severity: 'critical' }), finding('C1', 'C', 1, { severity: 'low' }), finding('C2', 'C', 1)],
      positions: [position('A', 1, 'Yes.'), position('B', 1, 'No.')],
      missing_context: [{ label: 'B', what: 'The retention policy', why: 'Not in the bundle' }],
      needs_experiment: [{ label: 'C', claim: 'The index is used', experiment: 'Run EXPLAIN.' }],
      rejected: [{ label: 'C', kind: 'finding', title: 'Made-up quote', reason: 'the quote is not on brief.md:1-1', item: finding('C3', 'C', 1, { title: 'Made-up quote', quote: 'invented' }) }],
    }),
    round(2, {
      seats: [
        { label: 'A', seat: 'Grok', requested_model: 'grok-4.7', model: 'grok-4.7', effort: 'high', attempts: tried('grok', 1800), seconds: 1800, ok: false, problem: 'the request failed: no data for 900 s' },
        { label: 'B', seat: 'Gemini', requested_model: 'gemini-4-argon', model: 'gemini-4-argon', effort: 'high', attempts: tried('gemini', 300), seconds: 300, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
        { label: 'C', seat: 'Claude', requested_model: 'claude-opus-5-5', model: 'claude-opus-5-5', effort: 'high', attempts: tried('claude', 200), seconds: 200, ok: true, usage: { input: 1, output: 1, reasoning: 1 } },
      ],
      positions: [position('B', 2, 'Yes, after all.', ['A:Q1'])],
      responses: [
        response('B', 2, 'A1', 'agree'),
        response('C', 2, 'A1', 'agree'),
        response('C', 2, 'B1', 'agree'),
        response('B', 2, 'C1', 'disagree'),
        response('B', 2, 'A:Q1', 'agree'),
      ],
    }),
  ];
  const text = renderSynthesis('Sample', [{ id: 'Q1', text: 'Archive or delete?' }], rounds);

  it('names each label with its real seat, and records the seats that failed', () => {
    expect(text).toContain('| A | Grok | grok-4.7 | high |');
    expect(text).toContain('- Round 2, Reviewer A (Grok): the request failed: no data for 900 s');
    expect(text).toContain('- Round 1, Reviewer A (Grok): Grok summary.');
  });

  it('groups findings and orders each group by agreeing seats, then severity', () => {
    const order = ['### Open disagreement (1)', '#### C1', '### Tradeoff (0)', '### Consensus (2)', '#### A1', '#### B1', '### Single-model catch (1)', '#### C2', '### Retracted (0)'];
    const at = order.map((heading) => text.indexOf(heading));
    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("shows each seat's position by round, what changed it, and the stances on it", () => {
    expect(text).toContain('- **Reviewer A (Grok)** (A:Q1): Consensus; agree: B');
    expect(text).toContain('  - Round 1 (confidence 0.6): No. Reasons: Reasons for No.');
    expect(text).toContain('  - Round 2 (confidence 0.6, changed by A:Q1): Yes, after all. Reasons: Reasons for Yes, after all.');
  });

  it('says when a finding came in the last round, so no seat could respond to it', () => {
    const late = renderSynthesis('Sample', [], [round(1), round(2, { findings: [finding('A2', 'A', 2)] })]);
    expect(late).toContain('Reviewer A (Grok), round 2, confidence 0.5; no responses; raised in the last round, so no seat could respond.');
    expect(text).toContain('Reviewer C (Claude), round 1, confidence 0.5; no responses.');
  });

  it('shows a quote verbatim even when it holds backticks', () => {
    const quoted = renderSynthesis('Sample', [], [round(1, { findings: [finding('A1', 'A', 1, { quote: '`a` and ``b``' })] })]);
    expect(quoted).toContain('- Cited: `brief.md:1-1` ``` `a` and ``b`` ```');
  });

  it('lists rejected items, missing context and experiments', () => {
    expect(text).toContain('- Round 1, Reviewer C (Claude), finding "Made-up quote": the quote is not on brief.md:1-1');
    expect(text).toContain('- Reviewer B (Gemini), round 1: The retention policy (Not in the bundle)');
    expect(text).toContain('- Reviewer C (Claude), round 1: The index is used Experiment: Run EXPLAIN.');
  });

  it('lists every note, so a citation accepted off its lines shows where the quote is', () => {
    const noted = renderSynthesis('Sample', [], [round(1, {
      notes: [
        { label: 'A', title: 'Finding A1', problem: 'cites brief.md:3-3, found on line 1', anchor: { file: 'brief.md', line_start: 3, line_end: 3, quote: 'brief' }, cited: ['third line'], found_on: [1] },
        { label: 'B', title: 'Q1', problem: 'gives no position on Q1' },
      ],
    })]);
    expect(noted).toContain('## Notes (checks that rejected nothing)');
    expect(noted).toContain('- Round 1, Reviewer A (Grok), "Finding A1": cites brief.md:3-3, found on line 1');
    expect(noted).toContain('- Round 1, Reviewer B (Gemini), "Q1": gives no position on Q1');
    expect(text).toContain('## Notes (checks that rejected nothing)\n\nNone.');
  });
});
