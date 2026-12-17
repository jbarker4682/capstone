import { randomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { fieldRefusal } from '../../index.ts';

describe('fieldRefusal', () => {
  it('reads no descriptor from an issue another schema raised', () => {
    const random = randomSource(1);
    const [typeIssue] = z.string().safeParse(random.int(0, 9)).error?.issues ?? [];
    const [customIssue] = z.string().refine(() => false).safeParse(random.word()).error?.issues ?? [];
    if (typeIssue === undefined || customIssue === undefined) {
      throw new Error('both schemas refuse their value');
    }
    expect(fieldRefusal(typeIssue)).toBeUndefined();
    expect(fieldRefusal(customIssue)).toBeUndefined();
  });
});
