import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Io } from '../../../types.ts';
import { withRunFolder } from '../with-run-folder.ts';
import type { RunOptions, Host } from '../../types.ts';

const PID = 4242;

// A process to run in: its signals are only those a test sends, and `alive` are the other processes running.
function fakeHost(alive: number[] = []) {
  const listeners = new Map<NodeJS.Signals, ((signal: NodeJS.Signals) => void)[]>();
  const raised: NodeJS.Signals[] = [];
  const host: Host = {
    pid: PID,
    on: (signal, listener) => {
      listeners.set(signal, [...(listeners.get(signal) ?? []), listener]);
    },
    off: (signal, listener) => {
      listeners.set(signal, (listeners.get(signal) ?? []).filter((one) => one !== listener));
    },
    kill: (pid, signal) => {
      if (signal !== 0) {raised.push(signal);}
      else if (pid !== PID && !alive.includes(pid)) {throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' });}
    },
  };
  const send = (signal: NodeJS.Signals) => (listeners.get(signal) ?? []).forEach((listener) => listener(signal));
  const listening = () => [...listeners.values()].reduce((count, list) => count + list.length, 0);
  return { host, send, raised, listening };
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'run-folder-'));
  mkdirSync(join(root, 'specs/x'), { recursive: true });
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = {
    cwd: root,
    env: { PATH: '/usr/bin', SECRET_TOKEN: 'value-never-recorded' },
    now: () => new Date('2026-11-07T12:00:00Z'),
    sleep: () => Promise.resolve(),
    random: () => 0,
    run: () => Promise.reject(new Error('no process should run')),
    post: () => Promise.reject(new Error('no request should be sent')),
    bws: () => Promise.reject(new Error('no key should be read')),
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  const options: RunOptions = { root, folder: join(root, 'specs/x/run'), lock: join(root, 'specs/x/consult.lock'), name: 'consult', shown: 'specs/x', record: { command: 'consult-run', mode: 'consult' } };
  const runFile = (): unknown => JSON.parse(readFileSync(join(options.folder, 'run.json'), 'utf8'));
  const logFile = () => readFileSync(join(options.folder, 'run.log'), 'utf8');
  return { root, io, out, err, options, runFile, logFile };
}

describe('withRunFolder', () => {
  it('records the run at its start and at its end, logs every printed line, and removes the lock', async () => {
    const { io, out, options, runFile, logFile } = setup();
    const { host, listening } = fakeHost();
    let during: unknown;
    let lock: unknown;
    const code = await withRunFolder(io, options, async (run) => {
      during = runFile();
      lock = JSON.parse(readFileSync(options.lock, 'utf8'));
      run.io.out('hello');
      run.io.err('oops');
      return 3;
    }, host);
    expect(code).toBe(3);
    expect(during).toMatchObject({ command: 'consult-run', mode: 'consult', outcome: 'running', pid: PID, node: process.version, env_names: ['PATH', 'SECRET_TOKEN'] });
    expect(lock).toMatchObject({ pid: PID });
    expect(runFile()).toMatchObject({ outcome: 'finished', exit_code: 3, finished: expect.any(String) });
    expect(readFileSync(join(options.folder, 'run.json'), 'utf8')).not.toContain('value-never-recorded');
    expect(out).toEqual(['hello']);
    expect(logFile()).toMatch(/^\S+ out hello\n\S+ err oops\n$/);
    expect(existsSync(options.lock)).toBe(false);
    expect(listening()).toBe(0);
  });

  it('records the stack of an error that ends the run, removes the lock, and passes the error on', async () => {
    const { io, options, runFile, logFile } = setup();
    const { host } = fakeHost();
    await expect(withRunFolder(io, options, () => Promise.reject(new Error('disk full')), host)).rejects.toThrow('disk full');
    expect(runFile()).toMatchObject({ outcome: 'failed', error: { name: 'Error', message: 'disk full', stack: expect.stringContaining('Error: disk full') } });
    expect(logFile()).toContain('err Error: disk full');
    expect(existsSync(options.lock)).toBe(false);
  });

  it('records a signal, removes the lock, stops listening, and raises the signal again', async () => {
    const { io, options, runFile, logFile } = setup();
    const { host, send, raised, listening } = fakeHost();
    let before = 0;
    await withRunFolder(io, options, async () => {
      before = listening();
      send('SIGTERM');
      return 0;
    }, host);
    expect(before).toBe(3);
    expect(runFile()).toMatchObject({ outcome: 'interrupted', signal: 'SIGTERM' });
    expect(logFile()).toContain('err interrupted by SIGTERM');
    expect(raised).toEqual(['SIGTERM']);
    expect(existsSync(options.lock)).toBe(false);
    expect(listening()).toBe(0);
  });

  it.each([
    ['a running process', [777], { pid: 777, started: 'T' }, 'a consult run is already in progress for specs/x (process 777, started T)'],
    ['a process that is no longer running', [], { pid: 778, started: 'T' }, 'specs/x/consult.lock was left by process 778 (started T), which is no longer running: delete it and run again'],
    ['no process', [], {}, 'a consult run is already in progress for specs/x, or an older run left specs/x/consult.lock: delete it if no run is in progress'],
  ])('refuses a lock held by %s, and says whose it is', async (_case, alive, owner, message) => {
    const { io, err, options } = setup();
    writeFileSync(options.lock, JSON.stringify(owner));
    let ran = false;
    const code = await withRunFolder(io, options, async () => {
      ran = true;
      return 0;
    }, fakeHost(alive).host);
    expect(code).toBe(1);
    expect(err).toEqual([message]);
    expect(ran).toBe(false);
    expect(existsSync(options.lock)).toBe(true);
    expect(existsSync(options.folder)).toBe(false);
  });
});
