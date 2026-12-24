import { join } from 'node:path';
import { reportDir, type TestTarget } from 'tools-test-common/reports';
import { configDefaults, type ViteUserConfig } from 'vitest/config';

type TestConfig = NonNullable<ViteUserConfig['test']>;
type Reporters = Extract<NonNullable<TestConfig['reporters']>, readonly unknown[]>;

/**
 * Vitest's own default reporters plus JUnit. Listing reporters replaces Vitest's defaults (Vitest reporters guide), so
 * the defaults are kept, and with them the github-actions reporter, whose job summary "highlights flaky tests that
 * required retries". Its summary is titled `<project>:<target>` when Nx runs the task, since many Vitest runs append
 * to one job summary (Phase 4 plan P3).
 */
export function ciReporters(defaults: readonly string[], title: string | undefined): Reporters {
  const kept = defaults.map((name): Reporters[number] => {
    if (name !== 'github-actions' || title === undefined) {return name;}
    const titled: Reporters[number] = ['github-actions', { jobSummary: { title } }];
    return titled;
  });
  return [...kept, 'junit'];
}

// Nx sets these in each task's process ("Nx Environment Variables")
function nxTaskTitle(): string | undefined {
  const project = process.env['NX_TASK_TARGET_PROJECT'];
  const target = process.env['NX_TASK_TARGET_TARGET'];
  return project && target ? `${project}:${target}` : undefined;
}

/**
 * The settings a CI run adds to a unit or functional config: reporters (above), the JUnit file in the kind's report
 * folder, and one retry of a failed test, which the github-actions summary reports as flaky (plan.md Complexity
 * Tracking: retried only after the failure is recorded).
 */
export function ciTestSettings(kind: TestTarget): Pick<TestConfig, 'reporters' | 'outputFile' | 'retry'> {
  return {
    reporters: ciReporters(configDefaults.reporters, nxTaskTitle()),
    outputFile: { junit: join(reportDir(kind), 'junit.xml') },
    retry: 1,
  };
}
