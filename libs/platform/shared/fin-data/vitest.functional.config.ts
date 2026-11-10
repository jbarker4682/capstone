import { createFunctionalTestConfig } from 'tools-test-isolated/functional';

export default createFunctionalTestConfig({ environment: 'node', database: 'postgres' });
