import type { Anchor, ConsultAnswer, ConsultFinding, ConsultPosition, ConsultResponse } from './consult/schema.ts';

// The bundle's files by path, each as its lines (the original text, without the `n→` prefixes the prompt adds).
export type Manifest = ReadonlyMap<string, readonly string[]>;

export function manifestOf(files: readonly { name: string; text: string }[]): Manifest {
  return new Map(files.map((file) => {
    const lines = file.text.split('\n');
    return [file.name, file.text.endsWith('\n') ? lines.slice(0, -1) : lines];
  }));
}

// The Grok calibration (2026-11-08) had 9 verbatim quotes cited 1 or 2 lines off: 6 cited a later line of the
// same hard-wrapped bullet or sentence, 2 cited the next bullet (+1), and 1 cited the previous bullet (-1).
// A quote within 2 lines of the cited range is accepted and recorded in `notes` with both `cited` and `found_on`,
// while its cited `line_start` and `line_end` stay unchanged (#134, owner decision D2 / 5B).
const LINE_TOLERANCE = 2;

// Every 1-based line of `anchor.file` that holds `anchor.quote.trim()`.
export function foundOn(manifest: Manifest, anchor: Anchor): number[] {
  const lines = manifest.get(anchor.file);
  const quote = anchor.quote.trim();
  if (lines === undefined || quote === '') {return [];}
  return lines.flatMap((line, index) => (line.includes(quote) ? [index + 1] : []));
}

function nearbyLines(manifest: Manifest, anchor: Anchor): number[] {
  return foundOn(manifest, anchor).filter((line) => line >= anchor.line_start - LINE_TOLERANCE && line <= anchor.line_end + LINE_TOLERANCE);
}

// Why a citation does not hold, or undefined when it does: the file is in the bundle, the lines exist, and the
// quote appears on one of the cited lines or within LINE_TOLERANCE lines of them. Plain text comparison, no
// patterns (#130, #134).
export function anchorProblem(manifest: Manifest, anchor: Anchor): string | undefined {
  const lines = manifest.get(anchor.file);
  if (lines === undefined) {return `cites ${anchor.file}, which is not in the bundle`;}
  if (anchor.line_start < 1 || anchor.line_end < anchor.line_start || anchor.line_end > lines.length) {
    return `cites ${anchor.file}:${anchor.line_start}-${anchor.line_end}, but the file has ${lines.length} lines`;
  }
  const quote = anchor.quote.trim();
  if (quote === '') {return `cites ${anchor.file}:${anchor.line_start}-${anchor.line_end} with an empty quote`;}
  const cited = lines.slice(anchor.line_start - 1, anchor.line_end);
  if (cited.some((line) => line.includes(quote)) || nearbyLines(manifest, anchor).length > 0) {return undefined;}
  return `the quote is not on ${anchor.file}:${anchor.line_start}-${anchor.line_end}`;
}

function findingAnchors(finding: ConsultFinding): Anchor[] {
  const main = { file: finding.file, line_start: finding.line_start, line_end: finding.line_end, quote: finding.quote };
  return finding.secondary_anchor === null ? [main] : [main, finding.secondary_anchor];
}

// A finding holds only when every citation in it holds and every file it says it searched is in the bundle.
export function findingProblem(manifest: Manifest, finding: ConsultFinding): string | undefined {
  for (const anchor of findingAnchors(finding)) {
    const problem = anchorProblem(manifest, anchor);
    if (problem !== undefined) {return problem;}
  }
  const unknown = finding.searched_files.find((file) => !manifest.has(file));
  return unknown === undefined ? undefined : `says it searched ${unknown}, which is not in the bundle`;
}

// `item` is the rejected item as the seat wrote it, `anchor` the citation that failed when one did, `cited` the
// text of the lines it cites when they exist, and `found_on` the 1-based lines in `anchor.file` where the quote
// actually appears when it is elsewhere in the file (#134, failure seam 25).
export type Rejection = {
  kind: 'finding' | 'position' | 'citation' | 'response';
  title: string;
  reason: string;
  item: ConsultFinding | ConsultPosition | ConsultResponse | Anchor;
  anchor?: Anchor;
  cited?: string[];
  found_on?: number[];
};

// A rule the answer broke that rejects nothing: a question it gave no position on, a changed_by id that names
// no item, or a verbatim quote accepted within LINE_TOLERANCE lines of its cited range (failure seams 26, 28; #134).
export type Note = {
  title: string;
  problem: string;
  anchor?: Anchor;
  cited?: string[];
  found_on?: number[];
};

// What the answer is checked against: the bundle, the consult's question ids, every item id so far, and the
// seat's own earlier item ids.
export type CheckContext = { manifest: Manifest; questionIds: ReadonlySet<string>; knownIds: ReadonlySet<string>; ownIds: ReadonlySet<string> };

export type CheckedAnswer = {
  findings: ConsultFinding[];
  positions: ConsultPosition[];
  responses: ConsultResponse[];
  rejected: Rejection[];
  notes: Note[];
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
