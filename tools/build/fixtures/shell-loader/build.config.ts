import { defineBuildConfig } from '../../src/index.ts';

// Hosts the web sample; not a federated remote itself
export const config = defineBuildConfig({ entry: 'src/main.ts', federation: false });
