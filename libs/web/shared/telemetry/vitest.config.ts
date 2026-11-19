import { createUnitTestConfig } from 'tools-test-isolated/unit';

// The relay flushes on the document's visibilitychange
export default createUnitTestConfig({ environment: 'dom' });
