import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Io } from './review-cli.ts';

// Checks and messages: specs/008-ai-review-agents/contracts/review-cli.md

const BOT = 'greptile-apps[bot]';
const SUMMARY_MARKER = '<!-- greptile_summary -->';
const CONFIDENCE_FIVE = '<!-- greptile_confidence_score:5 -->';
const FINDINGS = 'Review findings';
const SKIP = 'Review skip';
const CLOSES = /Closes #\d+/;
const ANSWER = /^(\S+) \| (fixed|kept) \| (.*\S.*)$/;
// Greptile's summary footer: `Last reviewed commit: ["…"](https://github.com/<repo>/commit/<sha>)`.
const REVIEWED_COMMIT = /Last reviewed commit:.*?\/commit\/([0-9a-f]{40})/;

type Comment = { url: string; body: string; createdAt: string };
type Pr = { head: string; body: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function gh(io: Io, args: string[]): Promise<string> {
  const result = await io.run('gh', args, { cwd: io.cwd, env: io.env });
  if (result.code !== 0) {throw new Error(`gh ${args.join(' ')} failed: ${result.stderr.trim()}`);}
  return result.stdout;
}

async function readPr(io: Io, pr: string): Promise<Pr> {
  const output: unknown = JSON.parse(await gh(io, ['pr', 'view', pr, '--json', 'headRefOid,body']));
  if (!isRecord(output) || typeof output['headRefOid'] !== 'string' || typeof output['body'] !== 'string') {
    throw new Error(`gh pr view ${pr}: unexpected output`);
  }
  return { head: output['headRefOid'], body: output['body'] };
}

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

type Section = { heading: string; start: number; end: number };

function sections(body: string): Section[] {
  const found = [...body.matchAll(/^## (.+)$/gm)].map((m) => ({ heading: m[1]?.trim() ?? '', start: m.index }));
  return found.map((s, i) => ({ ...s, end: found[i + 1]?.start ?? body.length }));
}

function sectionText(body: string, heading: string): string | undefined {
  const section = sections(body).find((s) => s.heading === heading);
  return section === undefined ? undefined : body.slice(section.start, section.end).split('\n').slice(1).join('\n');
}

// Only the named section changes; every other byte of the body is kept.
export function replaceSection(body: string, heading: string, content: string): string {
  const block = `## ${heading}\n\n${content.trim()}\n`;
  const section = sections(body).find((s) => s.heading === heading);
  if (section === undefined) {return `${body.replace(/\n*$/, '')}\n\n${block}`;}
  const rest = body.slice(section.end);
  return body.slice(0, section.start) + block + (rest === '' ? '' : `\n${rest}`);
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

type Status = { label: string; ok: boolean };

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

async function writeSection(io: Io, pr: string, body: string, heading: string, content: string): Promise<number> {
  const updated = replaceSection(body, heading, content);
  if (!CLOSES.test(updated)) {
    io.err('refusing to edit: Closes #<issue> would be missing');
    return 1;
  }
  const work = mkdtempSync(join(tmpdir(), 'review-pr-'));
  try {
    const file = join(work, 'body.md');
    writeFileSync(file, updated);
    await gh(io, ['pr', 'edit', pr, '--body-file', file]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  io.out(`updated ## ${heading} on PR ${pr}`);
  return 0;
}

export async function prFindings(pr: string, from: string, io: Io): Promise<number> {
  const lines = readFileSync(resolve(io.cwd, from), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const incomplete = lines.filter((line) => !ANSWER.test(line));
  if (incomplete.length > 0) {
    incomplete.forEach((line) => io.err(`incomplete answer: ${line}`));
    return 1;
  }
  const { head, body } = await readPr(io, pr);
  return writeSection(io, pr, body, FINDINGS, [`Answered at ${head}`, '', ...lines].join('\n'));
}

export async function prSkip(pr: string, reason: string, io: Io): Promise<number> {
  const { head, body } = await readPr(io, pr);
  return writeSection(io, pr, body, SKIP, `Skipped by owner at ${head}: ${reason.trim()}`);
}
