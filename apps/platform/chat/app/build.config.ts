import { defineBuildConfig } from 'tools-build';

export const config = defineBuildConfig({
  // Bundle npm packages, so dist/ runs with `node main.js` and no install (research R7, FR-031)
  bundleDependencies: true,
  // pg requires pg-native only when native mode is forced, which this app never does (ADR 0032)
  external: ['pg-native'],
  // Lambda Web Adapter's handler: run.sh beside main.js, executable (spec 013 contract AWS 1.1)
  files: ['run.sh'],
});
