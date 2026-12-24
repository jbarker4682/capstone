import { createHash } from 'node:crypto';

// Names the terminal session a check ran in, so a cached result counts only there (owner, 2026-11-22). Under Claude
// Code each Bash call's shell is its own session with no terminal; its parent `claude` sits on the owner's terminal,
// whose session leader is the terminal's shell (probe 2026-11-22). So the first process up the chain with a
// controlling terminal names the terminal, the same for every hook and Bash call in it.

export interface TerminalKeySources {
  /** A file's text, or undefined when it cannot be read */
  readonly readFile: (path: string) => string | undefined;
  /** The process to start from (the bin's own) */
  readonly pid: number;
  readonly env: Readonly<Record<string, string | undefined>>;
}

interface Stat {
  readonly ppid: number;
  readonly session: number;
  readonly ttyNr: number;
  readonly startTime: string;
}

const BOOT_ID = '/proc/sys/kernel/random/boot_id';
// A process chain deeper than this is not a real one
const MAX_DEPTH = 64;

/** The fields of /proc/<pid>/stat we use: read after the last ")", since a command name may hold spaces or ")" */
function statOf(text: string | undefined): Stat | undefined {
  if (text === undefined) {return undefined;}
  // After ") ": state (field 3), ppid (4), pgrp (5), session (6), tty_nr (7), …, starttime (22)
  const fields = text.slice(text.lastIndexOf(')') + 2).trim().split(' ');
  const [ppid, session, ttyNr, startTime] = [fields[1], fields[3], fields[4], fields[19]].map(Number);
  if (ppid === undefined || session === undefined || ttyNr === undefined || startTime === undefined) {return undefined;}
  if ([ppid, session, ttyNr, startTime].some(Number.isNaN)) {return undefined;}
  return { ppid, session, ttyNr, startTime: String(startTime) };
}

/** The session ID and its leader's start time, from the first process up the chain with a controlling terminal */
function terminalSession(sources: TerminalKeySources): string | undefined {
  let pid = sources.pid;
  for (let depth = 0; depth < MAX_DEPTH && pid > 0; depth++) {
    const stat = statOf(sources.readFile(`/proc/${pid}/stat`));
    if (stat === undefined) {return undefined;}
    if (stat.ttyNr !== 0) {
      const leader = statOf(sources.readFile(`/proc/${stat.session}/stat`));
      return `${stat.session}:${leader?.startTime ?? 'gone'}`;
    }
    pid = stat.ppid;
  }
  return undefined;
}

/** The agent's session from the hook (`<agent>:<session id>`), unless its ID is empty or lib.sh's "unknown" */
function agentSession(env: TerminalKeySources['env']): string | undefined {
  const session = env['LOGIN_CHECK_SESSION'] ?? '';
  const id = session.slice(session.lastIndexOf(':') + 1);
  return id === '' || id === 'unknown' ? undefined : session;
}

/**
 * A short hash of the boot ID (new after a reboot or WSL restart) and the terminal's session leader (its SID and
 * start time, so a reused PID gets another key). Without a terminal, the agent's session; without either, the bin's
 * own PID, so nothing is reused.
 */
export function terminalKey(sources: TerminalKeySources): string {
  const boot = sources.readFile(BOOT_ID)?.trim() ?? 'no-boot-id';
  const terminal = terminalSession(sources);
  const agent = agentSession(sources.env);
  const scope = terminal !== undefined ? `tty:${terminal}` : agent !== undefined ? `agent:${agent}` : `pid:${sources.pid}`;
  return createHash('sha256').update(`${boot}:${scope}`).digest('hex').slice(0, 16);
}
