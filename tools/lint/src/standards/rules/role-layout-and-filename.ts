import { posix } from 'node:path';
import type { AST, Rule } from 'eslint';
import { UPPER_CASE_NAME } from '../constants.ts';
import { projectPath } from '../functions/project-path.ts';

// Spec 016 contracts/enforcement-matrix.md section 3.6, with the phase 5 plan's C5 (a)-(c) and C10: checks 1-3 judge
// the path alone, check 4 a functions/ file's exports, check 5 a source file's name against its one exported value
const CLASSES_FOLDER = /\/src\/classes\//;
const UNIT_IN_MOCKS = /\/mocks\/.*\.unit\.[jt]sx?$/;
const BARREL_TEST = /\/index\.(unit|test)\.[jt]sx?$/;
const FUNCTIONS_FILE = /\/functions\/[^/]+\.ts$/;
const NOT_JUDGED = /(\/tests\/|\/generated\/|\.d\.ts$|\.mock\.tsx?$|\.(unit|test|spec)\.tsx?$|\.config\.ts$)/;
const ROLE_FILES = new Set(['index.ts', 'types.ts', 'constants.ts', 'styles.ts', 'functions.ts', 'cli.ts', 'main.tsx', 'mount.tsx', 'registry.ts']);
const COMPOSITION_FILE = /-cli\.ts$/;
// An option's configuration file keeps its role suffix and exports one UPPER_CASE configuration object
// (folder-layout-file-roles: vendors/x-ai/responses-adapter.ts exports GROK_RESPONSES)
const OPTION_CONFIGURATION_FILE = /-(adapter|provider|source|client)\.ts$/;
const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SOURCE_FILE = /^\/src\/.+\.tsx?$/;
const FIRST_LINE: AST.SourceLocation = { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } };

// The names of the module's exported values (types do not count); an `export *` adds an unknown number, so it counts
// as two
function exportedValues(program: AST.Program): readonly string[] {
  return program.body.flatMap((statement): string[] => {
    if (statement.type === 'ExportDefaultDeclaration') {
      return ['default'];
    }
    if (statement.type === 'ExportAllDeclaration') {
      return ['*', '*'];
    }
    if (statement.type !== 'ExportNamedDeclaration' || ('exportKind' in statement && statement.exportKind === 'type')) {
      return [];
    }
    const { declaration } = statement;
    if (declaration?.type === 'VariableDeclaration') {
      return declaration.declarations.flatMap(({ id }) => (id.type === 'Identifier' ? [id.name] : ['*']));
    }
    if (declaration?.type === 'FunctionDeclaration' || declaration?.type === 'ClassDeclaration') {
      return [declaration.id.name];
    }
    return statement.specifiers
      .filter((specifier) => !('exportKind' in specifier && specifier.exportKind === 'type'))
      .map(({ exported }) => (exported.type === 'Identifier' ? exported.name : String(exported.value)));
  });
}

// Check 5: a file with one exported value is named after it, lowercase and hyphenated (compared with hyphens and
// underscores removed and case ignored, so acronyms need no splitting); a React component (a PascalCase export of a
// .tsx file) gives its file its exact name (ADR 0107)
function matchesExport(fileName: string, exported: string): boolean {
  const base = fileName.replace(/\.tsx?$/, '');
  if (fileName.endsWith('.tsx') && /^[A-Z]/.test(exported) && !UPPER_CASE_NAME.test(exported)) {
    return base === exported;
  }
  return KEBAB_CASE.test(base) && base.replaceAll('-', '') === exported.replaceAll('_', '').toLowerCase();
}

function isNameJudged(path: string, fileName: string, exported: string): boolean {
  if (!SOURCE_FILE.test(path) || NOT_JUDGED.test(path) || ROLE_FILES.has(fileName) || COMPOSITION_FILE.test(fileName)) {
    return false;
  }
  return !(OPTION_CONFIGURATION_FILE.test(fileName) && UPPER_CASE_NAME.test(exported));
}

export const ROLE_LAYOUT_AND_FILENAME: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Files sit in role folders and are named after their one exported value' },
    schema: [],
    messages: {
      classes: 'No generic src/classes/ folder: put errors in src/errors/ and schemas in src/zod-schemas/ (folder-layout-file-roles).',
      unitInMocks: 'Mock data is named *.mock.ts: a *.unit.ts file in mocks/ runs as an empty test suite (folder-layout-file-roles).',
      barrelTest: 'index.ts is a barrel: test the module it re-exports, beside that module (no-barrel-index-tests).',
      oneFunction: 'A functions/ file exports one function; it exports {{names}} (folder-layout-file-roles).',
      fileName: "This file's one exported value is '{{exported}}': name the file after it (file-names-match-primary-export, ADR 0107).",
    },
  },
  create(context) {
    const path = projectPath(context);
    const fileName = posix.basename(path);
    return {
      Program(program) {
        const report = (messageId: string, data: Record<string, string> = {}): void => {
          context.report({ loc: FIRST_LINE, messageId, data });
        };
        if (CLASSES_FOLDER.test(path)) {
          report('classes');
        }
        if (UNIT_IN_MOCKS.test(path)) {
          report('unitInMocks');
        }
        if (BARREL_TEST.test(path)) {
          report('barrelTest');
        }
        const exported = exportedValues(program);
        if (FUNCTIONS_FILE.test(path) && fileName !== 'index.ts' && !NOT_JUDGED.test(path) && exported.length > 1) {
          report('oneFunction', { names: exported.join(', ') });
        }
        const [only] = exported;
        if (exported.length === 1 && only !== undefined && only !== 'default' && isNameJudged(path, fileName, only)) {
          if (!matchesExport(fileName, only)) {
            report('fileName', { exported: only });
          }
        }
      },
    };
  },
};
