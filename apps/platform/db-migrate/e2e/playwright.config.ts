import { createE2EConfig } from 'tools-test-e2e/config';

// The migration job opens no port, so there is no web server: the e2e script runs Playwright inside with-postgres,
// which keeps one database for the whole run, and the tests run the job from a copy of its build output
export default createE2EConfig({});
