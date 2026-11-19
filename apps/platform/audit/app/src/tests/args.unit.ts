import { parseExportArgs, USAGE } from '../args.ts';

const USER = '00000000-0000-4000-8000-000000000100';
const TRACE = '0123456789abcdef0123456789abcdef';

describe('parseExportArgs', () => {
  it.each([
    [['export', '--expense', '12'], { by: 'expense', query: { expense: '12' }, selector: { recordId: '12' } }],
    [['export', '--conversation', USER], { by: 'conversation', query: { conversation: USER }, selector: { conversationId: USER } }],
    [['export', '--user', USER], { by: 'user', query: { user: USER }, selector: { userId: USER } }],
    [['export', '--trace', TRACE], { by: 'trace', query: { trace: TRACE }, selector: { traceId: TRACE } }],
  ])('reads %j', (argv, expected) => {
    expect(parseExportArgs(argv)).toEqual(expected);
  });

  it.each([
    ['no command', []],
    ['another command', ['import', '--expense', '12']],
    ['no selector', ['export']],
    ['two selectors', ['export', '--expense', '12', '--trace', TRACE]],
    ['an unknown option', ['export', '--name', 'Jane Smith']],
    ['a positional value', ['export', 'Jane Smith']],
    ['an expense id that is not a whole number', ['export', '--expense', '1.5']],
    ['a user that is not a uuid', ['export', '--user', 'Jane Smith']],
    ['a conversation that is not a uuid', ['export', '--conversation', 'Jane Smith']],
    ['a trace that is not 32 hex characters', ['export', '--trace', 'abc']],
  ])('refuses %s with the usage line, never repeating a value', (_what, argv) => {
    expect(() => parseExportArgs(argv)).toThrow(USAGE);
    expect(() => parseExportArgs(argv)).not.toThrow(/Jane Smith/);
  });
});
