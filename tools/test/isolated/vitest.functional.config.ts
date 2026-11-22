import { fileURLToPath } from 'node:url';
import { createFunctionalTestConfig } from './src/functional/config.ts';

export default createFunctionalTestConfig({
  overrides: {
    root: fileURLToPath(new URL('./fixtures/sample', import.meta.url)),
    // This run's root is the sample fixture, so src/** resolves inside it and coverage could only measure fixture
    // code, which Sonar indexes as test code and cannot map (#283)
    test: { coverage: { enabled: false } },
  },
});
