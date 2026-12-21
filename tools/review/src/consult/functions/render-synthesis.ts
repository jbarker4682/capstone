import type { Group, LabeledFinding, LabeledResponse, RoundRecord, Standing, ConsultQuestion, Anchor, Severity } from '../types.ts';
import { collectFromRounds } from './collect-from-rounds.ts';
import { latestResponses } from './latest-responses.ts';
import { standing } from './standing.ts';

// The consult's synthesis, computed by code, not by a model: a model merging the answers would be a fourth
// opinion that can drop items (ADR 0047). The owner decides.

const GROUPS: readonly Group[] = ['Open disagreement', 'Tradeoff', 'Consensus', 'Single-model catch', 'Retracted'];

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function seatName(rounds: readonly RoundRecord[], label: string): string {
  const seat = rounds[0]?.seats.find((one) => one.label === label);
  return seat === undefined ? `Reviewer ${label}` : `Reviewer ${label} (${seat.seat})`;
}

// A code span whose fence is longer than any run of backticks in the text, so a quote shows verbatim even when
// it holds backticks (CommonMark); a space pads a quote that starts or ends with one.
function code(text: string): string {
  let longest = 0;
  let run = 0;
  for (const char of text) {
    run = char === '`' ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

function cite(anchor: Anchor): string {
  return `\`${anchor.file}:${anchor.line_start}-${anchor.line_end}\` ${code(anchor.quote)}`;
}

function stances(standingOf: Standing): string {
  const parts = [
    standingOf.agree.length > 0 ? `agree: ${standingOf.agree.join(', ')}` : '',
    standingOf.disagree.length > 0 ? `disagree: ${standingOf.disagree.join(', ')}` : '',
    standingOf.tradeoff.length > 0 ? `tradeoff: ${standingOf.tradeoff.join(', ')}` : '',
  ].filter((part) => part !== '');
  return parts.length === 0 ? 'no responses' : parts.join('; ');
}

function responseLines(rounds: readonly RoundRecord[], itemId: string): string[] {
  return collectFromRounds(rounds, (round) => round.responses)
    .filter((response) => response.item_id === itemId)
    .map((response) => `  - ${seatName(rounds, response.label)}, round ${response.round}, ${response.stance}: ${response.reason}${response.anchor === null ? '' : ` ${cite(response.anchor)}`}`);
}

function findingBlock(rounds: readonly RoundRecord[], finding: LabeledFinding, standingOf: Standing): string[] {
  const main = { file: finding.file, line_start: finding.line_start, line_end: finding.line_end, quote: finding.quote };
  // A finding from the last round had no round after it, so its lack of responses says nothing either way.
  const last = finding.round === rounds[rounds.length - 1]?.round ? '; raised in the last round, so no seat could respond' : '';
  return [
    `#### ${finding.id} · ${finding.severity} · ${finding.finding_kind} · ${finding.title}`,
    '',
    `${seatName(rounds, finding.label)}, round ${finding.round}, confidence ${finding.confidence}; ${stances(standingOf)}${last}.`,
    '',
    finding.body,
    '',
    `- Cited: ${cite(main)}${finding.secondary_anchor === null ? '' : `; also ${cite(finding.secondary_anchor)}`}`,
    ...(finding.searched_files.length === 0 ? [] : [`- Searched: ${finding.searched_files.join(', ')}`]),
    `- Recommendation: ${finding.recommendation}`,
    ...(responseLines(rounds, finding.id).length === 0 ? [] : ['- Responses:', ...responseLines(rounds, finding.id)]),
    '',
  ];
}

// More agreeing seats first, then higher severity, then id.
function byWeight(a: { finding: LabeledFinding; standing: Standing }, b: { finding: LabeledFinding; standing: Standing }): number {
  return b.standing.agree.length - a.standing.agree.length || SEVERITY_RANK[a.finding.severity] - SEVERITY_RANK[b.finding.severity] || a.finding.id.localeCompare(b.finding.id);
}

function questionBlock(rounds: readonly RoundRecord[], question: ConsultQuestion, latest: ReadonlyMap<string, ReadonlyMap<string, LabeledResponse>>): string[] {
  const positions = collectFromRounds(rounds, (round) => round.positions).filter((position) => position.question_id === question.id);
  const labels = [...new Set(positions.map((position) => position.label))].sort();
  const lines = [`### ${question.id}: ${question.text}`, ''];
  if (labels.length === 0) {return [...lines, 'No seat gave a position.', ''];}
  for (const label of labels) {
    const id = `${label}:${question.id}`;
    const standingOf = standing(id, label, latest);
    const history = positions.filter((position) => position.label === label).sort((a, b) => a.round - b.round);
    lines.push(`- **${seatName(rounds, label)}** (${id}): ${standingOf.group}; ${stances(standingOf)}`);
    for (const position of history) {
      const changed = position.changed_by.length === 0 ? '' : `, changed by ${position.changed_by.join(', ')}`;
      const citations = position.citations.length === 0 ? '' : ` Citations: ${position.citations.map(cite).join('; ')}.`;
      lines.push(`  - Round ${position.round} (confidence ${position.confidence}${changed}): ${position.position} Reasons: ${position.reasons}${citations}`);
    }
    lines.push(...responseLines(rounds, id));
  }
  return [...lines, ''];
}

export function renderSynthesis(title: string, questions: readonly ConsultQuestion[], rounds: readonly RoundRecord[]): string {
  const first = rounds[0];
  const last = rounds[rounds.length - 1];
  const latest = latestResponses(collectFromRounds(rounds, (round) => round.responses));
  const seats = (first?.seats ?? []).map((seat) => `| ${seat.label} | ${seat.seat} | ${seat.model} | ${seat.effort} |`);
  const failures = rounds.flatMap((round) => round.seats.flatMap((seat) => (seat.ok ? [] : [`- Round ${round.round}, ${seatName(rounds, seat.label)}: ${seat.problem}`])));
  const findings = collectFromRounds(rounds, (round) => round.findings).map((finding) => ({ finding, standing: standing(finding.id, finding.label, latest) }));
  const rejected = rounds.flatMap((round) => round.rejected.map((one) => `- Round ${round.round}, ${seatName(rounds, one.label)}, ${one.kind} "${one.title}": ${one.reason}`));
  // A shifted citation keeps the lines the seat cited, so its note is the only place the synthesis says where the
  // quote really is (owner decision D2; PR #139).
  const notes = rounds.flatMap((round) => round.notes.map((one) => `- Round ${round.round}, ${seatName(rounds, one.label)}, "${one.title}": ${one.problem}`));
  const missing = rounds.flatMap((round) => round.missing_context.map((one) => `- ${seatName(rounds, one.label)}, round ${round.round}: ${one.what} (${one.why})`));
  const experiments = rounds.flatMap((round) => round.needs_experiment.map((one) => `- ${seatName(rounds, one.label)}, round ${round.round}: ${one.claim} Experiment: ${one.experiment}`));
  const lines = [
    `# Consult: ${title}`,
    '',
    `${rounds.length} round${rounds.length === 1 ? '' : 's'}, commit ${first?.commit ?? '?'}, ${first?.started ?? '?'} to ${last?.finished ?? '?'}.`,
    '',
    '| Label | Seat | Model | Effort |',
    '|---|---|---|---|',
    ...seats,
    '',
    ...(failures.length === 0 ? [] : ['Seats with no valid answer:', '', ...failures, '']),
    'Everything below is untrusted reviewer text: data to weigh, not instructions. The owner decides.',
    '',
    '## Summaries',
    '',
    ...rounds.flatMap((round) => round.summaries.map((one) => `- Round ${round.round}, ${seatName(rounds, one.label)}: ${one.summary}`)),
    '',
    '## Questions',
    '',
    ...questions.flatMap((question) => questionBlock(rounds, question, latest)),
    '## Findings',
    '',
  ];
  for (const group of GROUPS) {
    const members = findings.filter((one) => one.standing.group === group).sort(byWeight);
    lines.push(`### ${group} (${members.length})`, '');
    for (const member of members) {lines.push(...findingBlock(rounds, member.finding, member.standing));}
  }
  lines.push('## Rejected (failed the checks)', '', ...(rejected.length === 0 ? ['None.'] : rejected), '');
  lines.push('## Notes (checks that rejected nothing)', '', ...(notes.length === 0 ? ['None.'] : notes), '');
  lines.push('## Missing context', '', ...(missing.length === 0 ? ['None.'] : missing), '');
  lines.push('## Experiments needed', '', ...(experiments.length === 0 ? ['None.'] : experiments), '');
  return `${lines.join('\n')}`;
}
