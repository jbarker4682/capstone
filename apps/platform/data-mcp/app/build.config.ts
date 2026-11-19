import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  // Bundle npm packages, so dist/ runs with `node main.js` and no install, like chat, audit and db-migrate; the
  // libraries pull some in (OpenTelemetry through platform-shared-logging), and the e2e starts main.js directly
  bundleDependencies: true,
  // pg loads pg-native only in forced native mode, which this service never uses (ADR 0032)
  external: ['pg-native'],
  // Lambda Web Adapter's handler: run.sh beside main.js, executable (spec 013 contract AWS 1.1; Phase 7 plan P5 step 3)
  files: ['run.sh'],
});
