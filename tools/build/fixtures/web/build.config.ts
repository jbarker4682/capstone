import { defineBuildConfig } from '../../src/index.ts';

export const config = defineBuildConfig({
  chunks: { catalog: ['src/catalog'] },
});
