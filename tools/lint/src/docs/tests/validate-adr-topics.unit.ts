import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { workspaceRoot } from '@nx/devkit';
import { validateAdrTopics } from '../validate-adr-topics.ts';

// Each topic's record files. The rule tests generate every tree in a temporary folder; the last test checks the
// workspace's own docs/adrs/ (spec 015 Phase 3, T013)
type Topics = Readonly<Record<string, readonly string[]>>;

const VALID: Topics = { alpha: ['0001-first.md', '0002-second.md'], beta: ['0003-third.md'] };

function link(path: string): string {
  return `- [${path}](${path})\n`;
}

function write(dir: string, path: string, text: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}

// A fully linked tree: the README links the glossary beside the ADR folder, every topic entry file and every record;
// each topic entry file links its own records. A topic with no records gets its entry file and no folder
function writeTree(adrs: string, topics: Topics): void {
  const records = Object.entries(topics).flatMap(([topic, files]) => files.map((file) => `records/${topic}/${file}`));
  const entryFiles = Object.keys(topics).map((topic) => `${topic}-000.md`);
  write(adrs, '../glossary.md', '# Glossary\n');
  write(adrs, 'README.md', ['# Decisions\n\n', link('../glossary.md'), ...entryFiles.map(link), ...records.map(link)].join(''));
  write(adrs, '0000-template.md', '# Template\n');
  for (const [topic, files] of Object.entries(topics)) {
    write(adrs, `${topic}-000.md`, [`# ${topic}\n\n`, ...files.map((file) => link(`records/${topic}/${file}`))].join(''));
    for (const file of files) write(adrs, `records/${topic}/${file}`, `# ${file}\n`);
  }
}

function withoutLink(adrs: string, file: string, path: string): void {
  write(adrs, file, readFileSync(join(adrs, file), 'utf8').replace(link(path), ''));
}

// What the validator reports for a generated tree after one change to it, as [code, path] pairs
function problems(topics: Topics, change?: (adrs: string) => void): [string, string][] {
  const dir = mkdtempSync(join(tmpdir(), 'adr-topics-'));
  const adrs = join(dir, 'adrs');
  try {
    writeTree(adrs, topics);
    change?.(adrs);
    return validateAdrTopics(adrs).map((problem): [string, string] => [problem.code, problem.path]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('the ADR topic layout (spec 015, contracts/adr-topic-structure.md section 5)', () => {
  test('a tree whose README and topic entry files link every record has no problem', () => {
    assert.deepEqual(problems(VALID), []);
  });

  test('loose-adr-in-root: anything else in the root, and a numbered record directly in records/', () => {
    assert.deepEqual(problems(VALID, (adrs) => write(adrs, '0004-loose.md', '# Loose\n')), [['loose-adr-in-root', '0004-loose.md']]);
    assert.deepEqual(problems(VALID, (adrs) => write(adrs, 'notes.txt', 'notes\n')), [['loose-adr-in-root', 'notes.txt']]);
    assert.deepEqual(problems(VALID, (adrs) => write(adrs, 'records/0004-loose.md', '# Loose\n')), [
      ['loose-adr-in-root', 'records/0004-loose.md'],
    ]);
  });

  test('missing-topic-entry: a topic folder with no entry file', () => {
    assert.deepEqual(problems(VALID, (adrs) => mkdirSync(join(adrs, 'records/gamma'))), [['missing-topic-entry', 'records/gamma']]);
  });

  test('orphan-topic-entry: an entry file whose topic folder is missing or holds no record', () => {
    assert.deepEqual(problems({ ...VALID, gamma: [] }), [['orphan-topic-entry', 'gamma-000.md']]);
    assert.deepEqual(problems({ ...VALID, gamma: [] }, (adrs) => mkdirSync(join(adrs, 'records/gamma'))), [
      ['orphan-topic-entry', 'gamma-000.md'],
    ]);
  });

  test('duplicate-adr-number: one number on two records, in whichever topics', () => {
    const codes = problems({ ...VALID, beta: ['0003-third.md', '0001-again.md'] }).map(([code]) => code);
    assert.deepEqual(codes, ['duplicate-adr-number']);
  });

  test('adr-missing-from-topic-entry: a record its topic entry file does not link', () => {
    assert.deepEqual(problems(VALID, (adrs) => withoutLink(adrs, 'beta-000.md', 'records/beta/0003-third.md')), [
      ['adr-missing-from-topic-entry', 'records/beta/0003-third.md'],
    ]);
  });

  test('adr-missing-from-root-readme: a record or a topic entry file the README does not link', () => {
    assert.deepEqual(problems(VALID, (adrs) => withoutLink(adrs, 'README.md', 'records/alpha/0002-second.md')), [
      ['adr-missing-from-root-readme', 'records/alpha/0002-second.md'],
    ]);
    assert.deepEqual(problems(VALID, (adrs) => withoutLink(adrs, 'README.md', 'beta-000.md')), [
      ['adr-missing-from-root-readme', 'beta-000.md'],
    ]);
  });

  test('broken-adr-index-link: a link in the README or a topic entry file to nothing on disk', () => {
    assert.deepEqual(problems(VALID, (adrs) => appendFileSync(join(adrs, 'README.md'), link('records/alpha/9999-gone.md'))), [
      ['broken-adr-index-link', 'README.md'],
    ]);
    assert.deepEqual(problems(VALID, (adrs) => appendFileSync(join(adrs, 'alpha-000.md'), link('../gone.md'))), [
      ['broken-adr-index-link', 'alpha-000.md'],
    ]);
  });

  test('the workspace ADR folder (docs/adrs/) follows the layout', () => {
    assert.deepEqual(validateAdrTopics(join(workspaceRoot, 'docs/adrs')), []);
  });
});
