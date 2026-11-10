import { finDomain } from 'platform-shared-fin-data';
import { iamDomain } from 'platform-shared-iam-data';
import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  // The job runs from its build output alone, with no install (FR-031)
  bundleDependencies: true,
  // pg loads pg-native only in forced native mode, which this job never uses (ADR 0032)
  external: ['pg-native'],
  // Each domain's migrations beside main.js, where migrate reads them; the built job never reads a source folder
  files: [iamDomain, finDomain].map((domain) => ({ from: domain.migrations, to: `migrations/${domain.name}` })),
});
