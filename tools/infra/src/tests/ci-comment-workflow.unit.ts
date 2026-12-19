import { jobOf, readWorkflow } from '../workflow.ts';

// A `/verify` comment dispatches ci.yml (spec 013 Phase 3, reviews/phase-3-plan A1)
const workflow = readWorkflow('ci-comment.yml');
const dispatch = jobOf(workflow, 'dispatch');

describe('ci-comment.yml', () => {
  it('runs on new comments only', () => {
    expect(Object.keys(workflow.on)).toEqual(['issue_comment']);
    expect(workflow.on['issue_comment']).toEqual({ types: ['created'] });
  });

  it('may dispatch workflows and read pull requests, nothing else', () => {
    expect(workflow.permissions).toEqual({ actions: 'write', 'pull-requests': 'read' });
    for (const job of workflow.jobs.values()) {expect(job.permissions).toBeUndefined();}
  });

  it("acts only on the owner's exact /verify comment on a pull request", () => {
    expect(dispatch.if).toBe(
      "github.event.issue.pull_request && github.event.comment.body == '/verify' && github.event.comment.author_association == 'OWNER'",
    );
  });

  it('passes the pull request number through env:, so no comment text reaches a run: script', () => {
    expect(dispatch.env['PR']).toBe('${{ github.event.issue.number }}');
    const runs = dispatch.steps.flatMap((step) => (step.run === undefined ? [] : [step.run]));
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.filter((run) => run.includes('${{'))).toEqual([]);
  });
});
