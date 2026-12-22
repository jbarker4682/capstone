import { existsSync, readdirSync, readFileSync, type Dirent } from 'node:fs';
import { join, posix } from 'node:path';
import { relativeLinks, type MarkdownLink } from './markdown-links.ts';

// The topic-grouped ADR layout (spec 015, contracts/adr-topic-structure.md section 5): <topic>-000.md entry files in
// the ADR root, the numbered records under records/<topic>/. Problem paths are relative to the ADR root, with forward
// slashes.

// One numbered record under records/<topic>/ (spec 015 data-model.md section 2)
interface AdrRecordFile {
  readonly number: string;
  readonly topic: string;
  readonly fileName: string;
  readonly relativePath: string;
}

interface AdrValidationProblem {
  readonly code:
    | 'loose-adr-in-root'
    | 'missing-topic-entry'
    | 'orphan-topic-entry'
    | 'duplicate-adr-number'
    | 'adr-missing-from-topic-entry'
    | 'adr-missing-from-root-readme'
    | 'broken-adr-index-link';
  readonly path: string;
  readonly detail: string;
}

const README = 'README.md';
const RECORDS = 'records';
const ROOT_ENTRIES: ReadonlySet<string> = new Set([README, '0000-template.md', RECORDS]);
const TOPIC_FILE = /^([a-z0-9-]+)-000\.md$/;
const RECORD = /^(\d{4})-.*\.md$/;

function problem(code: AdrValidationProblem['code'], path: string, detail: string): AdrValidationProblem {
  return { code, path, detail };
}

function entryFile(topic: string): string {
  return `${topic}-000.md`;
}

// Sorted by name, so the problems come out in the same order on every file system
function entriesOf(dir: string): Dirent[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => Number(a.name > b.name) - Number(a.name < b.name));
}

function recordsOf(adrsRootDir: string, topic: string): AdrRecordFile[] {
  return entriesOf(join(adrsRootDir, RECORDS, topic)).flatMap((entry) => {
    const number = RECORD.exec(entry.name)?.[1];
    return number === undefined ? [] : [{ number, topic, fileName: entry.name, relativePath: posix.join(RECORDS, topic, entry.name) }];
  });
}

// Each index file's links. A file that is not there has none, so a missing README.md shows as every record and entry
// file it should link
function indexLinks(adrsRootDir: string, files: readonly string[]): Map<string, MarkdownLink[]> {
  return new Map(
    files.map((file): [string, MarkdownLink[]] => {
      const path = join(adrsRootDir, file);
      return [file, existsSync(path) ? relativeLinks(readFileSync(path, 'utf8')) : []];
    }),
  );
}

// "Linked in" a file: one of its links resolves to that path. The index files sit in the ADR root, so a target of
// theirs is already a path from it
function linksTo(links: readonly MarkdownLink[], path: string): boolean {
  return links.some((link) => posix.normalize(link.target) === path);
}

// Rule 1 (contract section 5.1, which the plan follows over data-model.md: D36)
function looseEntries(root: readonly Dirent[], recordsFolder: readonly Dirent[]): AdrValidationProblem[] {
  const inRoot = root.filter((entry) => !ROOT_ENTRIES.has(entry.name) && !TOPIC_FILE.test(entry.name));
  const inRecords = recordsFolder.filter((entry) => !entry.isDirectory() && RECORD.test(entry.name));
  const allowed = `the ADR root holds only ${README}, 0000-template.md, ${RECORDS}/ and <topic>-000.md files`;
  const belongs = `a numbered record belongs in ${RECORDS}/<topic>/`;
  return [
    ...inRoot.map((entry) => problem('loose-adr-in-root', entry.name, allowed)),
    ...inRecords.map((entry) => problem('loose-adr-in-root', posix.join(RECORDS, entry.name), belongs)),
  ];
}

// Rules 2 and 3. A topic's folder counts as non-empty when it holds a numbered record
function topicProblems(
  entryTopics: readonly string[],
  folderTopics: readonly string[],
  records: readonly AdrRecordFile[],
): AdrValidationProblem[] {
  const missing = folderTopics.filter((topic) => !entryTopics.includes(topic));
  const orphan = entryTopics.filter((topic) => !records.some((record) => record.topic === topic));
  return [
    ...missing.map((topic) => problem('missing-topic-entry', posix.join(RECORDS, topic), `the ADR root has no ${entryFile(topic)}`)),
    ...orphan.map((topic) => problem('orphan-topic-entry', entryFile(topic), `${RECORDS}/${topic}/ holds no numbered record`)),
  ];
}

// Rule 4: every record after the first to use a number
function duplicateNumbers(records: readonly AdrRecordFile[]): AdrValidationProblem[] {
  const firstUse = new Map<string, string>();
  const problems: AdrValidationProblem[] = [];
  for (const record of records) {
    const earlier = firstUse.get(record.number);
    if (earlier === undefined) firstUse.set(record.number, record.relativePath);
    else problems.push(problem('duplicate-adr-number', record.relativePath, `${earlier} already has number ${record.number}`));
  }
  return problems;
}

type IndexLinks = ReadonlyMap<string, readonly MarkdownLink[]>;

// Rule 5. A topic with no entry file is already reported as missing-topic-entry
function missingFromTopicEntries(records: readonly AdrRecordFile[], index: IndexLinks): AdrValidationProblem[] {
  return records.flatMap((record) => {
    const links = index.get(entryFile(record.topic));
    if (links === undefined || linksTo(links, record.relativePath)) return [];
    return [problem('adr-missing-from-topic-entry', record.relativePath, `${entryFile(record.topic)} has no link to it`)];
  });
}

// Rule 6
function missingFromReadme(paths: readonly string[], readme: readonly MarkdownLink[]): AdrValidationProblem[] {
  const unlinked = paths.filter((path) => !linksTo(readme, path));
  return unlinked.map((path) => problem('adr-missing-from-root-readme', path, `${README} has no link to it`));
}

// Rule 7: on disk, as the contract words it; the tracked-file check is check-links' (D34)
function brokenLinks(adrsRootDir: string, index: IndexLinks): AdrValidationProblem[] {
  return [...index].flatMap(([file, links]) =>
    links
      .filter((link) => !existsSync(join(adrsRootDir, link.target)))
      .map((link) => problem('broken-adr-index-link', file, `line ${link.line}: ${link.target} is not on disk`)),
  );
}

/**
 * The problems in an ADR folder's topic layout, `[]` when there is none: the seven rules of spec 015's
 * contracts/adr-topic-structure.md section 5.
 */
export function validateAdrTopics(adrsRootDir: string): AdrValidationProblem[] {
  const root = entriesOf(adrsRootDir);
  // No records/ yet is a layout to report on (every entry file is an orphan); no ADR folder at all is the caller's
  // mistake, and readdirSync says so
  const recordsFolder = existsSync(join(adrsRootDir, RECORDS)) ? entriesOf(join(adrsRootDir, RECORDS)) : [];
  const entryTopics = root.flatMap((entry) => {
    const topic = TOPIC_FILE.exec(entry.name)?.[1];
    return topic === undefined ? [] : [topic];
  });
  const folderTopics = recordsFolder.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  const records = folderTopics.flatMap((topic) => recordsOf(adrsRootDir, topic));
  const entryFiles = entryTopics.map(entryFile);
  const index = indexLinks(adrsRootDir, [README, ...entryFiles]);
  return [
    ...looseEntries(root, recordsFolder),
    ...topicProblems(entryTopics, folderTopics, records),
    ...duplicateNumbers(records),
    ...missingFromTopicEntries(records, index),
    ...missingFromReadme([...entryFiles, ...records.map((record) => record.relativePath)], index.get(README) ?? []),
    ...brokenLinks(adrsRootDir, index),
  ];
}
