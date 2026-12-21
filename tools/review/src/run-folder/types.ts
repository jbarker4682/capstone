// What a run needs from its process: its id, its signals, and a way to ask whether another process is running.
// Tests pass their own, so a test signal never reaches the test runner.
export type Host = {
  pid: number;
  on: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => void;
  off: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => void;
  kill: (pid: number, signal: NodeJS.Signals | 0) => void;
};

export type RunOptions = {
  root: string;
  // Where run.json, run.log and raw/ go.
  folder: string;
  // The lock file that keeps two runs apart.
  lock: string;
  // How messages name the run ("a consult run") and the folder it runs on.
  name: string;
  shown: string;
  // The command's own fields for run.json: command, mode, arguments, seats, commit, bundle.
  record: Record<string, unknown>;
};

// One attempt's folder: whole files (request.json, meta.json), files appended as data arrives (reply.sse,
// stdout.jsonl, stderr.txt), and events.jsonl, one line per event with the wall and monotonic time. Every write
// is synchronous, so each chunk is on disk before the next one is read.
export type AttemptFolder = {
  folder: string;
  write: (name: string, content: string) => void;
  append: (name: string, chunk: string | Buffer) => void;
  event: (type: string, fields?: Record<string, unknown>) => void;
};
