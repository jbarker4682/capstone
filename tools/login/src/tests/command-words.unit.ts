import { commandWords } from '../command-words.ts';

const words = (line: string): (readonly string[])[] => commandWords(line).map((command) => command.words);

describe('commandWords', () => {
  it('splits simple commands at shell separators', () => {
    expect(words('a b; c && d || e | f & g\nh')).toEqual([['a', 'b'], ['c'], ['d'], ['e'], ['f'], ['g'], ['h']]);
    expect(words('(cd x && run y)')).toEqual([['cd', 'x'], ['run', 'y']]);
  });

  it('keeps quoted text as one word, so its words never match a rule', () => {
    expect(words(`tool commit -m "fix: tool push later" 'a; b'`)).toEqual([['tool', 'commit', '-m', 'fix: tool push later', 'a; b']]);
    expect(words('say ""')).toEqual([['say', '']]);
  });

  it('removes escapes as the shell would', () => {
    expect(words(String.raw`a\ b "c\"d" "e\x" f\;g`)).toEqual([['a b', 'c"d', String.raw`e\x`, 'f;g']]);
    expect(words('one \\\ntwo')).toEqual([['one', 'two']]);
  });

  it('keeps leading NAME=value assignments apart from the words', () => {
    expect(words('A=1 B_2=x tool run C=3')).toEqual([['tool', 'run', 'C=3']]);
    expect(words('1A=x tool')).toEqual([['1A=x', 'tool']]);
    expect(words('ONLY=1')).toEqual([]);
  });

  it('returns each command its own assignments, unquoted, values cut at the first =', () => {
    expect(commandWords(`A=1 B="x y" tool; C=k=v other; plain`).map((command) => command.assignments)).toEqual([
      { A: '1', B: 'x y' },
      { C: 'k=v' },
      {},
    ]);
  });
});
