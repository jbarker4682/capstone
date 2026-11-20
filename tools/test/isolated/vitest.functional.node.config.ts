import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCI, reportDir } from 'tools-test-common/reports';
import { createFunctionalTestConfig } from './src/functional/config.ts';
import { coverageDir } from './src/shared/coverage-settings.ts';

export default createFunctionalTestConfig({
  environment: 'node',
  database: 'postgres',
  overrides: {
    root: fileURLToPath(new URL('./fixtures/postgres', import.meta.url)),
    test: {
      // The functional target runs the browser config first, which writes its coverage and junit.xml; this run keeps
      // its own folder and file instead (Vitest empties and locks a coverage folder per run, #255; #18 comment 2)
      coverage: { reportsDirectory: coverageDir('functional', 'coverage-node') },
      ...(isCI() && { outputFile: { junit: join(reportDir('functional'), 'junit-node.xml') } }),
    },
  },
});
