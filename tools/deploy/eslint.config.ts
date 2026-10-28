import { createESLintConfig } from 'tools-lint';

export default createESLintConfig({
  env: 'node',
  overrides: [
    {
      // Workaround: nx release loads this CommonJS file, and only require keeps @nx/js's class as its export
      // (spec 009 research R12); no other file here is CommonJS
      files: ['src/release/*.cjs'],
      rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
  ],
});
