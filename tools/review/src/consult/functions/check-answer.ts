import type { Anchor, ConsultAnswer, ConsultFinding, ConsultPosition, ConsultResponse, Note, Rejection } from '../types.ts';
import type { Manifest } from '../../types.ts';
import { foundOn } from './found-on.ts';
import { nearbyLines } from './nearby-lines.ts';
import { anchorProblem } from './anchor-problem.ts';
import { findingAnchors } from './finding-anchors.ts';
import { findingProblem } from './finding-problem.ts';

// What the answer is checked against: the bundle, the consult's question ids, every item id so far, and the
// seat's own earlier item ids.
type CheckContext = { readonly manifest: Manifest; readonly questionIds: ReadonlySet<string>; readonly knownIds: ReadonlySet<string>; readonly ownIds: ReadonlySet<string> };

type CheckedAnswer = {
  readonly findings: readonly ConsultFinding[];
  readonly positions: readonly ConsultPosition[];
  readonly responses: readonly ConsultResponse[];
  readonly rejected: readonly Rejection[];
  readonly notes: readonly Note[];
};

// The lines an anchor cites, when its file is in the bundle and the range exists.
function citedLines(manifest: Manifest, anchor: Anchor): string[] | undefined {
  const lines = manifest.get(anchor.file);
  if (lines === undefined || anchor.line_start < 1 || anchor.line_end < anchor.line_start || anchor.line_end > lines.length) {return undefined;}
  return lines.slice(anchor.line_start - 1, anchor.line_end);
}

// The note for a quote accepted within LINE_TOLERANCE lines of its cited range, not on the cited lines themselves.
function shiftedNote(manifest: Manifest, title: string, anchor: Anchor): Note | undefined {
  const cited = citedLines(manifest, anchor);
  const quote = anchor.quote.trim();
  if (cited === undefined || quote === '' || cited.some((line) => line.includes(quote))) {return undefined;}
  const nearby = nearbyLines(manifest, anchor);
  if (nearby.length === 0) {return undefined;}
  return {
    title,
    problem: `cites ${anchor.file}:${anchor.line_start}-${anchor.line_end}, found on line ${nearby.join(', ')}`,
    anchor,
    cited,
    found_on: nearby,
  };
}

// `found_on` is recorded whenever the quote is anywhere in the cited file, even when the cited range does not exist
// (owner decision D2; C6-2).
function rejection(manifest: Manifest, fields: { kind: Rejection['kind']; title: string; reason: string; item: Rejection['item'] }, anchor?: Anchor): Rejection {
  const cited = anchor === undefined ? undefined : citedLines(manifest, anchor);
  const matches = anchor === undefined ? [] : foundOn(manifest, anchor);
  return {
    ...fields,
    ...(anchor === undefined ? {} : { anchor }),
    ...(cited === undefined ? {} : { cited }),
    ...(matches.length === 0 ? {} : { found_on: matches }),
  };
}

// The anchor whose check fails, when one does.
function failedAnchor(manifest: Manifest, anchors: readonly (Anchor | null)[]): Anchor | undefined {
  return anchors.find((anchor): anchor is Anchor => anchor !== null && anchorProblem(manifest, anchor) !== undefined);
}

// What the next round may see of an answer, and what was rejected. A seat may retract only its own item, and
// only with a citation that holds (the anti-capitulation rule, #130); a response to an unknown id is rejected.
// A second position on one question is rejected, so the synthesis never drops the first silently (failure seam 27).
export function checkAnswer(context: CheckContext, answer: ConsultAnswer): CheckedAnswer {
  const { manifest } = context;
  const rejected: Rejection[] = [];
  const notes: Note[] = [];
  const findings = answer.findings.filter((finding) => {
    const problem = findingProblem(manifest, finding);
    if (problem !== undefined) {
      rejected.push(rejection(manifest, { kind: 'finding', title: finding.title, reason: problem, item: finding }, failedAnchor(manifest, findingAnchors(finding))));
      return false;
    }
    for (const anchor of findingAnchors(finding)) {
      const shifted = shiftedNote(manifest, finding.title, anchor);
      if (shifted !== undefined) {notes.push(shifted);}
    }
    return true;
  });
  const answered = new Set<string>();
  const positions = answer.positions.flatMap((position) => {
    const id = position.question_id;
    const title = `position on ${id}`;
    if (!context.questionIds.has(id)) {
      rejected.push(rejection(manifest, { kind: 'position', title, reason: `answers ${id}, which is not a question`, item: position }));
      return [];
    }
    if (answered.has(id)) {
      rejected.push(rejection(manifest, { kind: 'position', title, reason: `a second position on ${id}; the first is kept`, item: position }));
      return [];
    }
    answered.add(id);
    position.changed_by.filter((itemId) => !context.knownIds.has(itemId)).forEach((itemId) => notes.push({ title, problem: `changed_by names ${itemId}, which is not an item` }));
    const citations = position.citations.filter((citation) => {
      const problem = anchorProblem(manifest, citation);
      if (problem !== undefined) {
        rejected.push(rejection(manifest, { kind: 'citation', title, reason: problem, item: citation }, citation));
        return false;
      }
      const shifted = shiftedNote(manifest, title, citation);
      if (shifted !== undefined) {notes.push(shifted);}
      return true;
    });
    return [{ ...position, citations }];
  });
  [...context.questionIds].filter((id) => !answered.has(id)).forEach((id) => notes.push({ title: `position on ${id}`, problem: `no position on ${id}` }));
  const responses = answer.responses.filter((response) => {
    const title = `${response.stance} on ${response.item_id}`;
    const problem = responseProblem(context, response);
    if (problem !== undefined) {
      rejected.push(rejection(manifest, { kind: 'response', title, reason: problem, item: response }, failedAnchor(manifest, [response.anchor])));
      return false;
    }
    if (response.anchor !== null) {
      const shifted = shiftedNote(manifest, title, response.anchor);
      if (shifted !== undefined) {notes.push(shifted);}
    }
    return true;
  });
  return { findings, positions, responses, rejected, notes };
}

function responseProblem(context: CheckContext, response: ConsultResponse): string | undefined {
  if (!context.knownIds.has(response.item_id)) {return `answers ${response.item_id}, which is not an item`;}
  if (response.stance === 'retract') {
    if (!context.ownIds.has(response.item_id)) {return `retracts ${response.item_id}, which is another reviewer's item`;}
    if (response.anchor === null) {return 'retracts without a citation';}
  } else if (context.ownIds.has(response.item_id)) {
    return `answers its own item ${response.item_id}`;
  }
  return response.anchor === null ? undefined : anchorProblem(context.manifest, response.anchor);
}
