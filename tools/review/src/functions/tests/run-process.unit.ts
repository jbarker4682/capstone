import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runProcess } from '../run-process.ts';

describe('runProcess', () => {
  const options = { cwd: tmpdir(), env: { PATH: process.env['PATH'] ?? '' } };

  it('sends its input to the process on stdin', async () => {
    // git hash-object --stdin prints the hash of what it reads, so the hash proves the input arrived whole.
    const result = await runProcess('git', ['hash-object', '--stdin'], { ...options, input: 'consult bundle\n' });
    expect(result).toEqual({ code: 0, stdout: '5d8424983e3c13dc935a162dee745ce92b113633\n', stderr: '' });
  });

  it('gives each piece of output to onOutput as it arrives', async () => {
    const pieces: string[] = [];
    await runProcess('git', ['hash-object', '--stdin'], { ...options, input: 'consult bundle\n', onOutput: (stream, chunk) => pieces.push(`${stream}:${chunk}`) });
    expect(pieces.join('')).toBe('stdout:5d8424983e3c13dc935a162dee745ce92b113633\n');
  });

  it('says why a command could not start', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'no-commands-'));
    const result = await runProcess('claude', ['--version'], { cwd: tmpdir(), env: { PATH: empty } });
    expect(result.spawnError).toMatchObject({ code: 'ENOENT', syscall: 'spawn claude', path: 'claude' });
  });
});
