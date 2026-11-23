import { accountsFor, type CommandRule } from '../match-accounts.ts';

// Generated accounts and rules: the matcher for any registry, not the real one
const ACCOUNTS = {
  'account-a': { fix: { say: 'fix a', command: ['tool-a', 'login'] } },
  'account-b': { fix: { say: 'fix b' } },
  'account-c': { fix: { say: 'fix c' } },
};
type Key = keyof typeof ACCOUNTS;

const RULES: readonly CommandRule<Key>[] = [
  { words: ['tool-a'], accounts: ['account-a'] },
  { words: ['runner.js', 'go'], accounts: ['account-b'] },
  { words: ['*:target'], accounts: ['account-c'] },
  { words: ['step'], accounts: ['account-c', 'account-b'] },
  // A rule that picks its accounts from the command's words
  { words: ['pick'], accounts: (words) => (words.includes('--b') ? ['account-b'] : ['account-a', 'account-c']) },
];

const match = (line: string): Key[] => accountsFor(line, RULES, ACCOUNTS).map((need) => need.key);

describe('accountsFor', () => {
  it('matches consecutive words anywhere in a simple command', () => {
    expect(match('tool-a list')).toEqual(['account-a']);
    expect(match('runner.js go now')).toEqual(['account-b']);
    expect(match('runner.js later go')).toEqual([]);
  });

  it('matches a path by its last segment', () => {
    expect(match('node some/dir/runner.js go')).toEqual(['account-b']);
  });

  it('matches * as any characters, over the whole word', () => {
    expect(match('run project-x:target')).toEqual(['account-c']);
    expect(match('run project-x:target-more')).toEqual([]);
  });

  it('matches each part of a comma-separated word', () => {
    expect(match('run -t lint,step')).toEqual(['account-c', 'account-b']);
  });

  it('lists each account once, in rule order, across simple commands', () => {
    expect(match('step && runner.js go; tool-a x')).toEqual(['account-a', 'account-b', 'account-c']);
  });

  it('skips a command that starts with an account fix, so the fix runs', () => {
    expect(match('tool-a login --now')).toEqual([]);
    expect(match('tool-a login && tool-a list')).toEqual(['account-a']);
  });

  it('lets a rule pick its accounts from the matched command words', () => {
    expect(match('pick --b')).toEqual(['account-b']);
    expect(match('pick')).toEqual(['account-a', 'account-c']);
  });

  it('carries the inline assignments of the first command that needed each account', () => {
    expect(accountsFor('X=1 tool-a list; Y=2 tool-a more; runner.js go', RULES, ACCOUNTS)).toEqual([
      { key: 'account-a', env: { X: '1' } },
      { key: 'account-b', env: {} },
    ]);
  });

  it('matches nothing in quotes or in an unrelated command', () => {
    expect(match('say "tool-a list"')).toEqual([]);
    expect(match('other thing')).toEqual([]);
  });
});
