// Splits a shell line into simple commands and their words, the way the shell would quote them, so a rule matches
// only real command words: a word inside quotes ("… git push …") stays one word. A small tokenizer, not a regular
// expression over the line. Heredoc bodies and command substitution are not expanded.

/** One simple command: its leading NAME=value assignments, then its words */
export interface SimpleCommand {
  readonly assignments: Readonly<Record<string, string>>;
  readonly words: readonly string[];
}

interface Scan {
  readonly commands: SimpleCommand[];
  words: string[];
  word: string;
  inWord: boolean;
  quote: '' | "'" | '"';
}

// Outside quotes these end a simple command (&& and || are two of them, which leaves an empty command)
const SEPARATORS: ReadonlySet<string> = new Set([';', '&', '|', '\n', '(', ')']);
const SPACES: ReadonlySet<string> = new Set([' ', '\t', '\r']);
// Inside double quotes a backslash escapes only these (bash manual, Double Quotes)
const DOUBLE_ESCAPES: ReadonlySet<string> = new Set(['"', '\\', '$', '`', '\n']);

/** A leading NAME=value word: an environment assignment, not the command */
function isAssignment(word: string): boolean {
  const equals = word.indexOf('=');
  if (equals <= 0) {return false;}
  const name = word.slice(0, equals);
  const first = name.charCodeAt(0);
  if (first >= 48 && first <= 57) {return false;}
  return [...name].every((ch) => ch === '_' || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9'));
}

function endWord(scan: Scan): void {
  if (scan.inWord) {scan.words.push(scan.word);}
  scan.word = '';
  scan.inWord = false;
}

function endCommand(scan: Scan): void {
  endWord(scan);
  const start = scan.words.findIndex((word) => !isAssignment(word));
  if (start >= 0) {
    // The value is everything after the first "=", already unquoted by the scan
    const assignments = Object.fromEntries(scan.words.slice(0, start).map((word) => [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)]));
    scan.commands.push({ assignments, words: scan.words.slice(start) });
  }
  scan.words = [];
}

// Each step returns how many characters after the current one it consumed

function inSingle(scan: Scan, ch: string): number {
  if (ch === "'") {scan.quote = '';}
  else {scan.word += ch;}
  return 0;
}

function inDouble(scan: Scan, ch: string, next: string | undefined): number {
  if (ch === '"') {
    scan.quote = '';
    return 0;
  }
  if (ch === '\\' && next !== undefined && DOUBLE_ESCAPES.has(next)) {
    if (next !== '\n') {scan.word += next;}
    return 1;
  }
  scan.word += ch;
  return 0;
}

function unquoted(scan: Scan, ch: string, next: string | undefined): number {
  if (ch === '\\') {
    // A backslash-newline joins lines; any other escaped character is literal
    if (next !== undefined && next !== '\n') {
      scan.word += next;
      scan.inWord = true;
    }
    return 1;
  }
  if (ch === "'" || ch === '"') {
    scan.quote = ch;
    scan.inWord = true;
  } else if (SPACES.has(ch)) {endWord(scan);}
  else if (SEPARATORS.has(ch)) {endCommand(scan);}
  else {
    scan.word += ch;
    scan.inWord = true;
  }
  return 0;
}

function step(scan: Scan, ch: string, next: string | undefined): number {
  if (scan.quote === "'") {return inSingle(scan, ch);}
  if (scan.quote === '"') {return inDouble(scan, ch, next);}
  return unquoted(scan, ch, next);
}

/** The simple commands of a shell line, each with its leading NAME=value assignments apart from its words */
export function commandWords(line: string): SimpleCommand[] {
  const scan: Scan = { commands: [], words: [], word: '', inWord: false, quote: '' };
  const chars = [...line];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch !== undefined) {i += step(scan, ch, chars[i + 1]);}
  }
  endCommand(scan);
  return scan.commands;
}
