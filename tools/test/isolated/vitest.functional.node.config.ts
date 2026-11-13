import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCI, reportDir } from 'tools-test-common/reports';
import { createFunctionalTestConfig } from './src/functional/config.ts';

export default createFunctionalTestConfig({
  environment: 'node',
  database: 'postgres',
  overrides: {
    root: fileURLToPath(new URL('./fixtures/postgres', import.meta.url)),
    // The functional target runs the browser config first, which writes junit.xml; this run keeps its own file
    // instead of overwriting it (#18 comment 2)
    ...(isCI() && { test: { outputFile: { junit: join(reportDir('functional'), 'junit-node.xml') } } }),
  },
});
