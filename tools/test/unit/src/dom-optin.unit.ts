// @vitest-environment jsdom
describe('per-file DOM opt-in', () => {
  it('provides DOM globals', () => {
    expect(typeof document).not.toBe('undefined');
  });
});
