import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

// Relative Markdown links (spec 015, Phase 1 plan D33 to D35): what the ADR topic validator and the check-links
// command share. Paths are workspace-relative with forward slashes, as Git lists them. The scanner is hand-written
// because the spec's plan rules out a new dependency; it reads Markdown, the document being checked, not source code.
// Anchors are not checked (#111).

export interface MarkdownLink {
  /** The path the link names: no title, fragment or query, percent-encoding decoded */
  readonly target: string;
  /** 1-based */
  readonly line: number;
}

interface LinkProblem {
  readonly file: string;
  readonly line: number;
  readonly target: string;
  readonly detail: string;
}

// At any indent: a fence inside a list item sits deeper than the three spaces CommonMark gives a top-level one
const FENCE = /^(`{3,}|~{3,})/;
// An inline code span runs from a run of backticks to the next run of the same length (CommonMark 6.1)
const CODE_SPAN = /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g;
// "](" opens the destination of an inline link or an image: in angle brackets, or up to the first space or ")"; a
// title in quotes or parentheses may follow
const INLINE = /\]\(\s*(?:<([^<>]*)>|([^\s<>)]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/g;
// A reference definition, "[label]: destination". "[^label]:" is a footnote: what follows it is text
const DEFINITION = /^\s{0,3}\[(?!\^)[^\]]+\]:\s*(?:<([^<>]*)>|(\S+))/;
// http:, https:, mailto: and any other scheme: not a path in this workspace
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// The files the default set names outright; the rest of it is everything under docs/ and each project's README.md
const ROOT_DOCUMENTS = ['README.md', 'AGENTS.md', 'packages/README.md'];
const DOCS_FOLDER = 'docs/';

// The fence still open after a line: an opening line starts one, and only a bare run of the same character, at least
// as long, closes it (CommonMark 4.5)
function fenceAfter(open: string | undefined, line: string): string | undefined {
  const trimmed = line.trimStart();
  const run = FENCE.exec(trimmed)?.[1] ?? '';
  const rest = trimmed.slice(run.length);
  if (open !== undefined) return run.startsWith(open) && rest.trim() === '' ? undefined : open;
  // Backticks after a run of backticks make it an inline code span, not a fence
  const opens = run !== '' && !(run.startsWith('`') && rest.includes('`'));
  return opens ? run : undefined;
}

// The path a destination names, or '' when it names none in this workspace: a URL with a scheme, or a same-file
// anchor (nothing is left once the fragment is gone)
function linkedPath(destination: string): string {
  if (SCHEME.test(destination)) return '';
  const cut = destination.search(/[?#]/);
  const path = cut === -1 ? destination : destination.slice(0, cut);
  try {
    return decodeURIComponent(path);
  } catch {
    // A bare "%" in a file name is not percent-encoding: the text as written is the path
    return path;
  }
}

function lineTargets(line: string): string[] {
  // What a code span holds is sample text; a space keeps the text around it apart
  const text = line.replace(CODE_SPAN, ' ');
  return [DEFINITION.exec(text), ...text.matchAll(INLINE)]
    .map((match) => linkedPath(match?.[1] ?? match?.[2] ?? ''))
    .filter((target) => target !== '');
}

/**
 * Every relative link in a Markdown text: inline links, images and reference definitions, with angle-bracket
 * destinations, titles and percent-encoding read as Markdown reads them. Fenced code blocks, inline code spans, URLs
 * with a scheme and same-file anchors hold none.
 */
export function relativeLinks(markdown: string): MarkdownLink[] {
  const links: MarkdownLink[] = [];
  let fence: string | undefined;
  for (const [index, text] of markdown.split(/\r?\n/).entries()) {
    const inFence = fence !== undefined;
    fence = fenceAfter(fence, text);
    if (inFence || fence !== undefined) continue;
    for (const target of lineTargets(text)) links.push({ target, line: index + 1 });
  }
  return links;
}

// posix.normalize keeps a trailing slash, and the folders Git's listing gives (listedPaths) carry none
function plainPath(path: string): string {
  const normal = posix.normalize(path);
  return normal.endsWith('/') ? normal.slice(0, -1) : normal;
}

// A root-absolute target is read from the workspace root, as GitHub reads it; any other from the folder of the file
// that holds it
function resolveTarget(file: string, target: string): string {
  return plainPath(target.startsWith('/') ? `.${target}` : posix.join(posix.dirname(file), target));
}

/**
 * One problem per relative link, in the given files, whose target `exists` does not know. The caller decides what
 * exists: check-links passes the files and folders Git would track that are on disk (D34), so a link into an ignored
 * folder fails; tests pass their own.
 */
export function checkMarkdownLinks(root: string, files: readonly string[], exists: (path: string) => boolean): LinkProblem[] {
  return files.flatMap((file) =>
    relativeLinks(readFileSync(join(root, file), 'utf8')).flatMap(({ target, line }) => {
      const path = resolveTarget(file, target);
      return exists(path) ? [] : [{ file, line, target, detail: `not found: ${path}` }];
    }),
  );
}

function atOrUnder(file: string, path: string): boolean {
  const base = plainPath(path);
  return file === base || file.startsWith(`${base}/`);
}

/**
 * The Markdown files to check, out of the listed ones. Without paths: the default set, where each project's README.md
 * comes from the project roots the caller read from the project graph, never from a written list (D33). With paths:
 * every listed Markdown file that is one of them or sits under one; a path that matches none is the caller's mistake,
 * so it throws instead of checking less than was asked.
 */
export function linkFiles(listed: ReadonlySet<string>, paths: readonly string[], projectRoots: readonly string[]): string[] {
  const markdown = [...listed].filter((path) => path.endsWith('.md')).sort((a, b) => a.localeCompare(b));
  if (paths.length === 0) {
    const named = new Set([...ROOT_DOCUMENTS, ...projectRoots.map((root) => posix.join(root, 'README.md'))]);
    return markdown.filter((file) => named.has(file) || file.startsWith(DOCS_FOLDER));
  }
  const unmatched = paths.find((path) => !markdown.some((file) => atOrUnder(file, path)));
  if (unmatched !== undefined) throw new Error(`check-links: ${unmatched} matches no Markdown file that Git lists`);
  return markdown.filter((file) => paths.some((path) => atOrUnder(file, path)));
}

/**
 * The files in NUL-separated `git ls-files -z` output and every folder above them, the workspace root (`.`) included:
 * what a link may point at.
 */
export function listedPaths(lsFilesOutput: string): Set<string> {
  const listed = new Set<string>();
  for (const file of lsFilesOutput.split('\0')) {
    if (file === '') continue;
    listed.add(file);
    // Up to the first folder already there: its own parents went in with it
    for (let folder = posix.dirname(file); !listed.has(folder); folder = posix.dirname(folder)) listed.add(folder);
  }
  return listed;
}
