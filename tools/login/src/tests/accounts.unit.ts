import { ACCOUNTS, COMMAND_RULES, consultSeats, nxTarget } from '../accounts.ts';
import { accountsFor } from '../match-accounts.ts';

const keysFor = (line: string): string[] => accountsFor(line, COMMAND_RULES, ACCOUNTS).map((need) => need.key);

describe('the composition module', () => {
  it('names only registry keys in its rules, and every account has a fix', () => {
    const keys = Object.keys(ACCOUNTS);
    const named = COMMAND_RULES.flatMap((rule) => (typeof rule.accounts === 'function' ? rule.accounts([]) : rule.accounts));
    for (const account of named) {expect(keys).toContain(account);}
    for (const account of Object.values(ACCOUNTS)) {expect(account.fix.say).not.toBe('');}
  });

  it('writes an Nx target rule once for both of Nx forms', () => {
    const rules = nxTarget('project-x', 'target-y', ['account-a']);
    const accounts = { 'account-a': { fix: { say: 'fix' } } };
    const keys = (line: string): string[] => accountsFor(line, rules, accounts).map((need) => need.key);
    expect(keys('pnpm nx run project-x:target-y')).toEqual(['account-a']);
    expect(keys('pnpm nx target-y project-x --flag')).toEqual(['account-a']);
    expect(keys('pnpm nx target-y other')).toEqual([]);
  });

  it('never checks an account before the command that fixes it', () => {
    for (const [key, account] of Object.entries(ACCOUNTS)) {
      const fix = 'command' in account.fix ? account.fix.command : undefined;
      if (fix !== undefined) {expect(keysFor(fix.join(' '))).not.toContain(key);}
    }
  });

  it('never checks Ollama for the scripts that start and stop it (#297)', () => {
    expect(keysFor('pnpm ollama:hydrate')).toEqual([]);
    expect(keysFor('pnpm ollama:drain')).toEqual([]);
  });

  // The seat names are tools-review's published consult-run contract; the accounts are this registry's keys
  it('checks only the seats consult-run --seats names, and all of them otherwise (#297)', () => {
    const all = consultSeats([]);
    expect(all).toEqual(['bitwarden-tooling', 'claude-subscription']);
    expect(keysFor('node tools/review/bin/review.js consult-run dir --seats gemini')).toEqual(['bitwarden-tooling']);
    expect(keysFor('node tools/review/bin/review.js consult-run dir --seats claude')).toEqual(['claude-subscription']);
    expect(keysFor('node tools/review/bin/review.js consult-run dir --seats=grok,claude')).toEqual(['bitwarden-tooling', 'claude-subscription']);
    expect(keysFor('node tools/review/bin/review.js consult-run dir')).toEqual(all);
    expect(keysFor('node tools/review/bin/review.js consult-run dir --seats nobody')).toEqual(all);
    // consult-run trims and lowercases seat names, so these pick seats too; only real seat names match
    expect(keysFor('node tools/review/bin/review.js consult-run dir --seats Gemini')).toEqual(['bitwarden-tooling']);
    expect(keysFor(`node tools/review/bin/review.js consult-run dir --seats "gemini, claude"`)).toEqual(['bitwarden-tooling', 'claude-subscription']);
    expect(keysFor('node tools/review/bin/review.js consult-run dir --seats toString')).toEqual(all);
  });
});
