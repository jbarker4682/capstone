import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Io } from '../../../types.ts';

// PR #36's real Greptile comments (`gh api … --paginate --slurp`): one summary of 86f2eaa and three inline comments.
const fixtures = join(import.meta.dirname, '../../../../tests/unit/fixtures');

export const ISSUE_COMMENTS = readFileSync(join(fixtures, 'pr-36-issue-comments.json'), 'utf8');
const REVIEW_COMMENTS = readFileSync(join(fixtures, 'pr-36-review-comments.json'), 'utf8');
export const REVIEWED = '86f2eaa44a845d43237085d28872a7826204c710';
export const SUMMARY = 'https://github.com/jbarker4682/capstone/pull/36#issuecomment-6330751574';
export const INLINE = [
  'https://github.com/jbarker4682/capstone/pull/36#discussion_r4343788077',
  'https://github.com/jbarker4682/capstone/pull/36#discussion_r4343788086',
  'https://github.com/jbarker4682/capstone/pull/36#discussion_r4343788089',
];

export function answer(url: string): string {
  return `${url} | kept | not in scope`;
}

export function setup(body: string, head = REVIEWED) {
  const state: { body: string; edited: string | undefined; issueComments: string; reviewComments: string } = {
    body,
    edited: undefined,
    issueComments: ISSUE_COMMENTS,
    reviewComments: REVIEW_COMMENTS,
  };
  const out: string[] = [];
  const err: string[] = [];
  const cwd = mkdtempSync(join(tmpdir(), 'review-pr-test-'));
  const io: Io = {
    cwd,
    env: {},
    now: () => new Date('2026-10-22T12:00:00Z'),
    sleep: () => Promise.resolve(),
    random: () => 0,
    post: () => Promise.reject(new Error('no request should be sent')),
    bws: () => Promise.reject(new Error('a PR check reads no key')),
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    run: async (command, args) => {
      if (command !== 'gh') {throw new Error(`unexpected ${command}`);}
      if (args[0] === 'pr' && args[1] === 'view') {return { code: 0, stdout: JSON.stringify({ headRefOid: head, body: state.body }), stderr: '' };}
      if (args[0] === 'pr' && args[1] === 'edit') {
        state.edited = readFileSync(args[args.indexOf('--body-file') + 1] ?? '', 'utf8');
        return { code: 0, stdout: '', stderr: '' };
      }
      if (args[1]?.endsWith('/issues/36/comments')) {return { code: 0, stdout: state.issueComments, stderr: '' };}
      if (args[1]?.endsWith('/pulls/36/comments')) {return { code: 0, stdout: state.reviewComments, stderr: '' };}
      throw new Error(`unexpected gh ${args.join(' ')}`);
    },
  };
  const file = (text: string) => {
    writeFileSync(join(cwd, 'answers.txt'), text);
    return 'answers.txt';
  };
  return { io, out, err, state, file };
}

export const BODY = 'Spec 008.\n\nCloses #34\n';
