import { ciReporters } from '../ci-test-settings.ts';

// CI keeps Vitest's own reporters, so the github-actions job summary (with its flaky-test list) is not lost when
// JUnit is added (Phase 4 plan P3)
describe('ciReporters', () => {
  it("keeps Vitest's defaults and adds JUnit", () => {
    expect(ciReporters(['default'], undefined)).toEqual(['default', 'junit']);
  });

  it('titles the github-actions job summary with the Nx task', () => {
    expect(ciReporters(['default', 'github-actions'], 'chat-page:functional')).toEqual([
      'default',
      ['github-actions', { jobSummary: { title: 'chat-page:functional' } }],
      'junit',
    ]);
  });

  it('leaves the github-actions reporter as it is outside an Nx task', () => {
    expect(ciReporters(['minimal', 'github-actions'], undefined)).toEqual(['minimal', 'github-actions', 'junit']);
  });
});
