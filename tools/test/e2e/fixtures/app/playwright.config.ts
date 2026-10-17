import { createE2EConfig } from '../../src/config.ts';

export default createE2EConfig({ webServer: { command: 'node ../../bin/serve-static.js public 4310', port: 4310 } });
