import { defineBuildConfig } from 'tools-build';

// Hosts the sample app; not a federated remote itself
export const config = defineBuildConfig({ entry: 'src/main.ts', federation: false });
