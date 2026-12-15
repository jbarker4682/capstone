import { newTraceId } from '../new-trace-id.ts';

describe('newTraceId', () => {
  it('makes a 32-digit lowercase hex trace id', () => {
    expect(newTraceId()).toMatch(/^[0-9a-f]{32}$/);
  });
});
