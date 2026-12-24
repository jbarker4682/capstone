import type { Io } from '../../types.ts';
import { isRecord } from '../../functions/is-record.ts';
import { FINDINGS, ANSWER, CLOSES, SKIP } from '../constants.ts';
import { gh } from './gh.ts';
import { readPr } from './read-pr.ts';
import { sections } from './sections.ts';

// Checks and messages: specs/008-ai-review-agents/contracts/review-cli.md

const BOT = 'greptile-apps[bot]';
const SUMMARY_MARKER = '<!-- greptile_summary -->';
const CONFIDENCE_FIVE = '<!-- greptile_confidence_score:5 -->';
// Greptile's summary footer: `Last reviewed commit: ["…"](https://github.com/<repo>/commit/<sha>)`.
const REVIEWED_COMMIT = /Last reviewed commit:.*?\/commit\/([0-9a-f]{40})/;

type Comment = { readonly url: string; readonly body: string; readonly createdAt: string };

// `--slurp` wraps the pages in one array, so the output is an array of pages.
async function botComments(io: Io, path: string): Promise<Comment[]> {
  const pages: unknown = JSON.parse(await gh(io, ['api', path, '--paginate', '--slurp']));
  if (!Array.isArray(pages)) {throw new Error(`gh api ${path}: unexpected output`);}
  return pages
    .flat()
    .filter(isRecord)
    .filter((c) => isRecord(c['user']) && c['user']['login'] === BOT)
    .map((c) => ({ url: String(c['html_url']), body: String(c['body'] ?? ''), createdAt: String(c['created_at']) }));
}

function sectionText(body: string, heading: string): string | undefined {
  const section = sections(body).find((s) => s.heading === heading);
  return section === undefined ? undefined : body.slice(section.start, section.end).split('\n').slice(1).join('\n');
}

// Greptile edits its summary in place on each review, so answers count only for the commit they were written at.
function answers(body: string, head: string): Set<string> {
  const lines = (sectionText(body, FINDINGS) ?? '').split('\n').map((line) => line.trim());
  if (!lines.includes(`Answered at ${head}`)) {return new Set();}
  return new Set(lines.map((line) => ANSWER.exec(line)?.[1]).filter((url) => url !== undefined));
}

function plainText(body: string): string[] {
  const lines = body.replace(SUMMARY_MARKER, '').replace(/<[^>]*>/g, '').split('\n');
  return lines.map((line) => line.trimEnd()).filter((line, i, all) => line !== '' || (all[i - 1] ?? '').trimEnd() !== '');
}

type Status = { readonly label: string; readonly ok: boolean };

// A 5/5 summary needs no answer of its own; each inline comment still does, because the score is not a list of open
// findings (ADR 0102).
function itemStatus(item: { url: string; kind: string }, answered: Set<string>, summaryIsFive: boolean): Status {
  if (answered.has(item.url)) {return { label: 'answered', ok: true };}
  if (item.kind === 'summary' && summaryIsFive) {return { label: '5/5, no answer needed', ok: true };}
  return { label: 'unanswered', ok: false };
}

export async function prCheck(pr: string, io: Io): Promise<number> {
  const { head, body } = await readPr(io, pr);
  if (!CLOSES.test(body)) {
    io.err('PR body has no Closes #<issue>');
    return 1;
  }

  const skip = new RegExp(`^Skipped by owner at ${head}: (.+)$`, 'm').exec(sectionText(body, SKIP) ?? '');
  if (skip !== null) {
    io.out(`review skipped by owner: ${skip[1] ?? ''}`);
    io.out(`verified ${head}`);
    return 0;
  }

  const summaries = (await botComments(io, `repos/{owner}/{repo}/issues/${pr}/comments`))
    .filter((c) => c.body.startsWith(SUMMARY_MARKER))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const summary = summaries.at(-1);
  if (summary === undefined || REVIEWED_COMMIT.exec(summary.body)?.[1] !== head) {
    io.err(`Greptile has not reviewed ${head}: wait, or re-trigger its review`);
    return 1;
  }

  const inline = await botComments(io, `repos/{owner}/{repo}/pulls/${pr}/comments`);
  const answered = answers(body, head);
  const summaryIsFive = summary.body.includes(CONFIDENCE_FIVE);
  const items = [{ kind: 'summary', ...summary }, ...inline.map((c) => ({ kind: 'inline', ...c }))];
  io.out('untrusted reviewer text follows');
  for (const item of items) {
    io.out(`${item.url} ${item.kind} ${itemStatus(item, answered, summaryIsFive).label}`);
    plainText(item.body).forEach((line) => io.out(`  ${line}`));
  }
  const unanswered = items.filter((item) => !itemStatus(item, answered, summaryIsFive).ok);
  if (unanswered.length > 0) {
    unanswered.forEach((item) => io.err(`unanswered: ${item.url}`));
    return 1;
  }
  io.out(`verified ${head}`);
  return 0;
}
