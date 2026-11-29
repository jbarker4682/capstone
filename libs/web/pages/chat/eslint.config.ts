import { createESLintConfig } from 'tools-lint';

export default createESLintConfig({
  jsxA11y: 'strict',
  overrides: [
    {
      files: ['**/*.tsx'],
      rules: {
        // The answers scroll on their own and may hold no control (cards only), so their region takes focus for a
        // keyboard to scroll it (axe scrollable-region-focusable), and so does one answer's group while its content
        // overflows it; tabpanel is the rule's own default exemption
        'jsx-a11y/no-noninteractive-tabindex': ['error', { roles: ['tabpanel', 'region', 'group'] }],
      },
    },
  ],
});
