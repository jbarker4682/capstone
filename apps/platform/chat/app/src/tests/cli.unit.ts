import { parseCommand } from '../cli.ts';

describe('parseCommand', () => {
  it.each([
    [[], 'serve'],
    // Migrations moved to the migration job (FR-028)
    [['migrate'], 'usage'],
    [['serve'], 'usage'],
    [['--help'], 'usage'],
  ])('%j → %s', (args, command) => {
    expect(parseCommand(args)).toBe(command);
  });
});
