import { createESLintConfig } from 'tools-lint';

export default createESLintConfig({ env: 'node', ignores: ['fixtures/.tmp/**'] });