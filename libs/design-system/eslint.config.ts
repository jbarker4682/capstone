import { createESLintConfig } from 'tools-lint';

export default createESLintConfig({ env: 'browser', jsxA11y: 'strict', ignores: ['src/generated/**', 'fixtures/.tmp/**'] });
