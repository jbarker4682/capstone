import { createESLintConfig } from 'tools-lint';

export default createESLintConfig({
  env: 'node',
  overrides: [
    // Workaround: the axe helper runs only inside a test's DOM (jsdom or Vitest browser mode), which assertDom
    // checks first, although this tool is runtime:node; no other file here uses browser globals (ADR 0030)
    { files: ['src/shared/a11y.ts'], rules: { 'no-restricted-globals': 'off' } },
  ],
});
