import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  // The export runs from its build output alone, with no install, like the migration job (T045)
  bundleDependencies: true,
  // pg loads pg-native only in forced native mode, which the export never uses (ADR 0032)
  external: ['pg-native'],
});
