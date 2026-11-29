import { createESLintConfig } from 'tools-lint';

export default createESLintConfig({
  env: 'browser',
  jsxA11y: 'strict',
  ignores: ['src/generated/**', 'fixtures/.tmp/**'],
  overrides: [
    {
      files: ['**/*.tsx'],
      rules: {
        // A focusable separator is a widget (WAI-ARIA 1.2), the APG window splitter CollapsiblePanel's resize edge
        // uses, but aria-query lists separator only as structure; tabpanel is the rule's own default exemption
        'jsx-a11y/no-noninteractive-tabindex': ['error', { roles: ['tabpanel', 'separator'] }],
      },
    },
  ],
});
