import { fileURLToPath } from 'node:url';
import { createFunctionalTestConfig } from './src/functional/config.ts';

export default createFunctionalTestConfig({
  environment: 'node',
  database: 'postgres',
  overrides: { root: fileURLToPath(new URL('./fixtures/postgres', import.meta.url)) },
});
