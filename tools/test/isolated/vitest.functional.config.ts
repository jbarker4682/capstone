import { fileURLToPath } from 'node:url';
import { createFunctionalTestConfig } from './src/functional/config.ts';

export default createFunctionalTestConfig({
  overrides: { root: fileURLToPath(new URL('./fixtures/sample', import.meta.url)) },
});
