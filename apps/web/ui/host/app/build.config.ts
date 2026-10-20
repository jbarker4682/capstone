import { defineBuildConfig } from 'tools-build';

// The host provides shared libraries to micro-frontends; it is not itself a federated remote
export const config = defineBuildConfig({ federation: false });
