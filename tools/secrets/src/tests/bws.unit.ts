import type { ExecFileException } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { bwsResult } from '../bws.ts';
import { bwsProblem } from '../tool-secrets.ts';

// A generated value standing in for a seeded secret, and a call that carries it as an argument, as `secret create` does
const value = randomBytes(32).toString('hex');
const token = randomBytes(24).toString('base64url');
const cmd = `bws secret create KEY ${value} project-id --output none`;

function execError(fields: Partial<ExecFileException>): ExecFileException {
  return Object.assign(new Error(`Command failed: ${cmd}`), { cmd, ...fields });
}

describe('bwsResult', () => {
  it.each([
    ['stopped by the timeout', { killed: true, signal: 'SIGTERM' as const }, 'bws was stopped after 60000 ms'],
    ['stopped by a signal', { killed: false, signal: 'SIGKILL' as const }, 'bws was stopped by SIGKILL'],
    ['unable to start', { code: 'ENOENT' }, 'bws could not start (ENOENT)'],
  ])('gives a call %s a fixed reason that names no argument', (_name, fields, reason) => {
    const result = bwsResult(execError(fields), '', '');
    expect(result).toEqual({ code: null, stdout: '', stderr: reason });
    expect(bwsProblem('secret create', result, token)).not.toContain(value);
  });

  it("passes an exit code on with bws's own stderr", () => {
    expect(bwsResult(execError({ code: 2 }), '', 'Error: permission denied\n')).toEqual({ code: 2, stdout: '', stderr: 'Error: permission denied\n' });
  });

  it('is code 0 with the output when the call succeeded', () => {
    expect(bwsResult(null, '[]', '')).toEqual({ code: 0, stdout: '[]', stderr: '' });
  });
});
