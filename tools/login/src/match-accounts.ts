import type { Account } from './account.ts';
import { commandWords } from './command-words.ts';

/** One entry of the composition module's map: a word sequence and the accounts a command with those words needs */
export interface CommandRule<K extends string> {
  readonly words: readonly string[];
  /** The accounts, or a function of the matched command's words that picks them (a flag such as --seats) */
  readonly accounts: readonly K[] | ((words: readonly string[]) => readonly K[]);
}

/** An account a command needs, with that command's inline assignments, which its check uses (#297) */
export interface Need<K extends string> {
  readonly key: K;
  readonly env: Readonly<Record<string, string>>;
}

/** A rule word with "*" matches any characters there; the whole word must match */
function globMatches(pattern: string, text: string): boolean {
  const parts = pattern.split('*');
  const first = parts[0] ?? '';
  const last = parts.at(-1) ?? '';
  if (parts.length === 1) {return pattern === text;}
  if (!text.startsWith(first) || !text.endsWith(last) || text.length < first.length + last.length) {return false;}
  let at = first.length;
  for (const middle of parts.slice(1, -1)) {
    const found = text.indexOf(middle, at);
    if (found < 0 || found + middle.length > text.length - last.length) {return false;}
    at = found + middle.length;
  }
  return true;
}

/** The forms a command word can match by: itself, its last path segment, and each comma-separated part */
function formsOf(word: string): string[] {
  const forms = [word, word.slice(word.lastIndexOf('/') + 1)];
  if (word.includes(',')) {forms.push(...word.split(','));}
  return forms;
}

function wordMatches(pattern: string, word: string): boolean {
  return formsOf(word).some((form) => globMatches(pattern, form));
}

/** Whether the rule's words appear as consecutive words of the command */
function containsWords(command: readonly string[], words: readonly string[]): boolean {
  for (let start = 0; start + words.length <= command.length; start++) {
    if (words.every((pattern, i) => wordMatches(pattern, command[start + i] ?? ''))) {return true;}
  }
  return false;
}

function startsWithWords(command: readonly string[], words: readonly string[]): boolean {
  return words.length > 0 && words.length <= command.length && words.every((pattern, i) => wordMatches(pattern, command[i] ?? ''));
}

function ruleAccounts<K extends string>(rule: CommandRule<K>, words: readonly string[]): readonly K[] {
  return typeof rule.accounts === 'function' ? rule.accounts(words) : rule.accounts;
}

/**
 * The accounts a shell line needs, in rule order: each rule whose words appear in one of its simple commands, with
 * the inline assignments of the first command that needed it. A simple command that starts with any account's fix
 * command is skipped, so the fix itself always runs.
 */
export function accountsFor<K extends string>(
  line: string,
  rules: readonly CommandRule<K>[],
  accounts: Readonly<Record<K, Pick<Account, 'fix'>>>,
): Need<K>[] {
  const fixes = Object.values<Pick<Account, 'fix'>>(accounts).flatMap((account) => (account.fix.command === undefined ? [] : [account.fix.command]));
  const commands = commandWords(line).filter((command) => !fixes.some((fix) => startsWithWords(command.words, fix)));
  const matched = rules.flatMap((rule) =>
    commands
      .filter((command) => containsWords(command.words, rule.words))
      .flatMap((command) => ruleAccounts(rule, command.words).map((key): Need<K> => ({ key, env: command.assignments }))),
  );
  const needs = new Map<K, Need<K>>();
  for (const need of matched) {if (!needs.has(need.key)) {needs.set(need.key, need);}}
  return [...needs.values()];
}
