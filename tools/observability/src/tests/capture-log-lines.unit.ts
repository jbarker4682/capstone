import { captureLogLines } from '../index.ts';

describe('captureLogLines', () => {
  it('keeps the text and parses each non-empty line', () => {
    const capture = captureLogLines();
    capture.stream.write('{"message":"a"}\n');
    capture.stream.write('{"message":"b"}\n');

    expect(capture.text()).toBe('{"message":"a"}\n{"message":"b"}\n');
    expect(capture.lines()).toEqual([{ message: 'a' }, { message: 'b' }]);
  });

  it('refuses a line that is not a JSON object', () => {
    const capture = captureLogLines();
    capture.stream.write('[1]\n');

    expect(() => capture.lines()).toThrow('expected a JSON object per line, got: [1]');
  });
});
