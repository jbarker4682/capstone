import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  chunks: { form: ['src/lazy'] },
});
