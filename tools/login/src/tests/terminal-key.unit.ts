import { terminalKey, type TerminalKeySources } from '../terminal-key.ts';

// A generated /proc tree: process 100 runs from 90, which runs from 80 on a terminal in session 70
const BOOT = '/proc/sys/kernel/random/boot_id';

function stat(pid: number, ppid: number, session: number, ttyNr: number, startTime: number, name = 'proc'): string {
  // Fields 3 to 22: state, ppid, pgrp, session, tty_nr, then 14 more, starttime last
  const middle = Array.from({ length: 14 }, () => '0').join(' ');
  return `${pid} (${name}) S ${ppid} ${pid} ${session} ${ttyNr} ${middle} ${startTime} 0`;
}

function tree(files: Record<string, string>, pid = 100, env: Record<string, string> = {}): TerminalKeySources {
  return { readFile: (path) => files[path], pid, env };
}

const FILES: Record<string, string> = {
  [BOOT]: 'boot-1\n',
  '/proc/100/stat': stat(100, 90, 100, 0, 5000),
  '/proc/90/stat': stat(90, 80, 90, 0, 4000, 'a (tricky) name'),
  '/proc/80/stat': stat(80, 70, 70, 34822, 3000),
  '/proc/70/stat': stat(70, 1, 70, 34822, 1000),
};

describe('terminalKey', () => {
  it('names the session of the first process with a terminal, the same from any process below it', () => {
    const key = terminalKey(tree(FILES));
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(terminalKey(tree(FILES, 90))).toBe(key);
  });

  it('changes with the session, its leader start time and the boot ID', () => {
    const key = terminalKey(tree(FILES));
    expect(terminalKey(tree({ ...FILES, '/proc/80/stat': stat(80, 70, 71, 34822, 3000), '/proc/71/stat': stat(71, 1, 71, 34822, 1000) }))).not.toBe(key);
    expect(terminalKey(tree({ ...FILES, '/proc/70/stat': stat(70, 1, 70, 34822, 1001) }))).not.toBe(key);
    expect(terminalKey(tree({ ...FILES, [BOOT]: 'boot-2\n' }))).not.toBe(key);
  });

  it('uses the agent session without a terminal, unless its ID is empty or unknown; then the PID', () => {
    const noTerminal = { ...FILES, '/proc/80/stat': stat(80, 1, 80, 0, 3000) };
    const agent = terminalKey(tree(noTerminal, 100, { LOGIN_CHECK_SESSION: 'agy:conversation-1' }));
    expect(terminalKey(tree(noTerminal, 90, { LOGIN_CHECK_SESSION: 'agy:conversation-1' }))).toBe(agent);
    expect(terminalKey(tree(noTerminal, 100, { LOGIN_CHECK_SESSION: 'agy:conversation-2' }))).not.toBe(agent);
    for (const session of ['agy:unknown', 'agy:', '']) {
      const env = { LOGIN_CHECK_SESSION: session };
      expect(terminalKey(tree(noTerminal, 100, env))).not.toBe(terminalKey(tree(noTerminal, 90, env)));
    }
  });
});
