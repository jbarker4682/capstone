import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { workspaceRoot } from '@nx/devkit';
import { ESLint } from 'eslint';
import { createESLintConfig } from '../../configs/create-eslint-config.ts';
import { workspaceCompilerOptions } from './workspace/compiler-options.ts';
import { exportCollisions } from './workspace/export-collisions.ts';
import { workspaceManifests } from './workspace/manifests.ts';

// The Wave 2 branch audit BOM (governance root, docs/issues/19-wave-2-runtime-agnostic/handoff.md, "Full Verified Wave
// 2 Branch Audit BOM"): 2 re-export items, 7 alias items, 7 name items and 7 interface-hygiene items. Each row holds a
// representative fixture of the defect where a gate decides it, the gates that fixture must trigger, and what no
// fixture shows. The table lives here rather than in quickstart.md section 5 (owner, 2026-12-22).
const BOM_CATEGORIES = { R: 2, A: 7, N: 7, H: 7 };
const ENTRY_POINT_COLLISION = 'entry-point-symbols';
const NOT_ENFORCED = 'not enforced, owner decision';
const REVIEW = 'Rung 6 review';
const TYPECHECK = 'Rung 2 typecheck';
const CAPSTONE_RULE = /^capstone\//;

// A file of the linted project, by its path from the project folder; `code` gets the name of another workspace project
interface LintFixture {
  readonly file: string;
  readonly code: (workspaceProject: string) => string;
}

// A name two projects' entry points both export
interface CollisionFixture {
  readonly exportedName: string;
}

interface RecallRow {
  readonly item: string;
  readonly defect: string;
  readonly fixture: LintFixture | CollisionFixture | undefined;
  readonly gates: readonly string[];
  // What no fixture shows: parts that relied on checks dropped by owner decision, parts typecheck catches, and parts
  // left to Rung 6 review
  readonly rest: string;
}

const RECALL_TABLE: readonly RecallRow[] = [
  {
    item: 'R1',
    defect: 'chat contracts re-export 15 symbols of the shared data contracts',
    fixture: { file: 'src/index.ts', code: (project) => `export { checkActionRules, type ActionRule } from '${project}';\n` },
    gates: ['capstone/no-cross-project-reexport'],
    rest: 'none',
  },
  {
    item: 'R2',
    defect: '23 consumers import those symbols through the chat contracts',
    fixture: undefined,
    gates: [],
    rest: `${TYPECHECK}: once the R1 re-exports go, each such import names a symbol its source no longer exports`,
  },
  {
    item: 'A1',
    defect: "an indexed access type named DataTableColumn collides with design-system's DataTableColumn",
    fixture: { exportedName: 'DataTableColumn' },
    gates: [ENTRY_POINT_COLLISION],
    rest: `${REVIEW}: the same collision from a module that is not an entry point (contract 4.1 compares entry points)`,
  },
  {
    item: 'A2',
    defect: 'legacy FormComponent alias of A2UIFormResponse and a duplicate FormField alias',
    fixture: {
      file: 'src/features/a2ui/action-context.ts',
      code: () => "import type { A2UIFormResponse } from './types.ts';\n\nexport type FormComponent = A2UIFormResponse;\nexport type FormField = FormComponent;\n",
    },
    gates: ['capstone/no-filler-suffixes', 'capstone/no-refactor-alias'],
    rest: 'none',
  },
  {
    item: 'A3',
    defect: 'five legacy aliases in a test support file (DataTableComponent, CardComponent, FormComponent and others)',
    fixture: {
      file: 'tests/support/answer-fixture.ts',
      code: () =>
        "import type { A2UICardResponse, A2UIDataTableResponse } from '../../src/types.ts';\n\nexport type CardComponent = A2UICardResponse;\nexport type DataTableComponent = A2UIDataTableResponse;\n",
    },
    gates: ['capstone/no-filler-suffixes', 'capstone/no-refactor-alias'],
    rest: `${REVIEW}: the indexed access aliases among the five (contract 3.3 allows indexed access types)`,
  },
  {
    item: 'A4',
    defect: 'a file-private HistoryEvent type repeats the HistoryEvent the shared data contracts export',
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: semantic duplication by a private indexed access type, which neither Rung 3 (contract 3.3) nor Rung 4 (entry points only) judges`,
  },
  {
    item: 'A5',
    defect: 'file-private TableColumn and CardMeasure indexed access types (legacy Table naming)',
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: private indexed access types carry no export to compare and no filler suffix`,
  },
  {
    item: 'A6',
    defect: 'Surface imported as SurfaceModel, because the interface name collides with the component',
    fixture: {
      file: 'src/features/a2ui/components/Surface.tsx',
      code: () => "import { type Surface as SurfaceModel } from '../read-surface.ts';\n\nexport function Surface(): SurfaceModel | undefined {\n  return undefined;\n}\n",
    },
    gates: ['capstone/no-refactor-alias'],
    rest: 'none: contract 3.4 names SurfaceModel as a no-filler-suffixes catch, but an import name is not a declaration it judges, and no-refactor-alias refuses the rename',
  },
  {
    item: 'A7',
    defect: "react-aria's Column imported without an alias shadows design-system's own Column component",
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: a shadow import; no rule compares a third-party import's name with workspace exports`,
  },
  {
    item: 'N1',
    defect: 'SupportedModelEntry wrapper type, readSupportedModel, and two exports in one functions/ file',
    fixture: {
      file: 'src/functions/read-supported-model.ts',
      code: () =>
        'export interface SupportedModelEntry {\n  readonly providerModelKey: string;\n}\n\nexport function readSupportedModel(): SupportedModelEntry | undefined {\n  return undefined;\n}\n\nexport function supportedModelKeys(): readonly string[] {\n  return [];\n}\n',
    },
    gates: ['capstone/no-filler-suffixes', 'capstone/role-layout-and-filename'],
    rest: `${REVIEW}: the .entry return property (property names are not judged) and whether the wrapper type is needed`,
  },
  {
    item: 'N2',
    defect: 'constants named with a bare MODEL (FAKE_MODEL and the *_SUPPORTED_MODELS lists)',
    fixture: { file: 'src/language-models/fake-model.ts', code: () => "export const FAKE_MODEL = { name: 'fake' };\n" },
    gates: ['capstone/no-filler-suffixes'],
    rest: `${REVIEW}: the plural *_SUPPORTED_MODELS lists, which the BOM leaves as a question and contract 3.4 (trailing *Model and *_MODEL) does not name`,
  },
  {
    item: 'N3',
    defect: 'leftover PARTS, parts and entry names and a registry-entry error message',
    fixture: {
      file: 'src/functions/bindings-for.ts',
      code: () => "const PARTS = ['header', 'body'] as const;\n\nexport function bindingsFor(name: string): readonly string[] {\n  return PARTS.filter((part) => part === name);\n}\n",
    },
    gates: ['capstone/no-filler-suffixes'],
    rest: `${REVIEW}: the local parts and entry names and the error message wording (locals and strings are not judged)`,
  },
  {
    item: 'N4',
    defect: 'a parameter and a local named entry, left from CatalogEntry',
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: parameters and locals (contract 3.4 judges declarations only)`,
  },
  {
    item: 'N5',
    defect: 'a private schema named layout for Column, while its siblings carry their component names',
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: naming consistency between siblings`,
  },
  {
    item: 'N6',
    defect: 'mixed-case A2ui object keys instead of A2UI',
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: object keys (the dictionary's mixed-case acronym test is Rung 6 now)`,
  },
  {
    item: 'N7',
    defect: 'an error message says catalog where the code now says registry',
    fixture: undefined,
    gates: [],
    rest: `${REVIEW}: message wording`,
  },
  {
    item: 'H1',
    defect: 'five DataTable interfaces without readonly, mutable cells, columns and rows, and 11 properties without @example',
    fixture: { file: 'src/components/DataTable/types.ts', code: () => 'export interface DataTableRow {\n  cells: string[];\n}\n' },
    gates: ['capstone/interface-hygiene'],
    rest: `${NOT_ENFORCED}: @example on each property`,
  },
  {
    item: 'H2',
    defect: 'PagerProps without readonly and without @example on page',
    fixture: { file: 'src/components/DataTable/components/Pager/types.ts', code: () => 'export interface PagerProps {\n  page: number;\n}\n' },
    gates: ['capstone/interface-hygiene'],
    rest: `${NOT_ENFORCED}: @example on page`,
  },
  {
    item: 'H3',
    defect: 'StackProps without readonly and without @example on children',
    fixture: { file: 'src/components/Stack/types.ts', code: () => 'export interface StackProps {\n  gap: string;\n}\n' },
    gates: ['capstone/interface-hygiene'],
    rest: `${NOT_ENFORCED}: @example on children`,
  },
  {
    item: 'H4',
    defect: 'the three A2UI view props interfaces without readonly, multi-line JSDoc and @example',
    fixture: {
      file: 'src/features/a2ui/components/views/A2UICardView.tsx',
      code: () => 'export interface A2UICardViewProps {\n  title: string;\n}\n\nexport function A2UICardView({ title }: A2UICardViewProps): string {\n  return title;\n}\n',
    },
    gates: ['capstone/interface-hygiene'],
    rest: `${NOT_ENFORCED}: multi-line JSDoc and @example`,
  },
  {
    item: 'H5',
    defect: 'an internal Turn interface without readonly, JSDoc and @example, with a mutable content array',
    fixture: {
      file: 'src/providers/claude-api/create-anthropic-client.ts',
      code: () => 'interface Turn {\n  content: string[];\n}\n\nexport function createAnthropicClient(turns: readonly Turn[]): number {\n  return turns.length;\n}\n',
    },
    gates: ['capstone/interface-hygiene'],
    rest: `${NOT_ENFORCED}: JSDoc and @example`,
  },
  {
    item: 'H6',
    defect: 'internal Exchange, ErrorRecord and CheckRecord without readonly, JSDoc and @example, and out of member order',
    fixture: {
      file: 'src/providers/bedrock/live/bedrock-converse-check.ts',
      code: () =>
        'interface CheckRecord {\n  ok: boolean;\n}\n\nexport function bedrockConverseCheck(records: readonly CheckRecord[]): boolean {\n  return records.every((record) => record.ok);\n}\n',
    },
    gates: ['capstone/interface-hygiene'],
    rest: `${NOT_ENFORCED}: JSDoc, @example and member order`,
  },
  {
    item: 'H7',
    defect: "RuleDefinition out of member order, DecimalParts and ValueKind without property JSDoc, ValueKind shared with chat-page's",
    fixture: {
      file: 'src/functions/compare-decimal.ts',
      code: () =>
        'interface DecimalParts {\n  readonly whole: string;\n}\n\nexport function compareDecimal(left: DecimalParts, right: DecimalParts): number {\n  return left.whole.localeCompare(right.whole);\n}\n',
    },
    gates: ['capstone/no-filler-suffixes'],
    rest: `${NOT_ENFORCED}: member order, property JSDoc and @example; ${REVIEW}: the shared ValueKind name, which is not an entry-point export`,
  },
];

function bomItems(): readonly string[] {
  return Object.entries(BOM_CATEGORIES).flatMap(([category, size]) => Array.from({ length: size }, (_, index) => `${category}${index + 1}`));
}

async function lintGates(cwd: string, fixture: LintFixture, workspaceProject: string): Promise<readonly string[]> {
  const lint = new ESLint({ cwd, overrideConfigFile: true, overrideConfig: createESLintConfig({ env: 'node' }) });
  const [result] = await lint.lintText(fixture.code(workspaceProject), { filePath: fixture.file });
  const rules = (result?.messages ?? []).flatMap(({ ruleId }) => (ruleId !== null && CAPSTONE_RULE.test(ruleId) ? [ruleId] : []));
  return [...new Set(rules)].sort();
}

// Two generated projects whose entry points both export the name, compared as entry-point-symbols compares them
function collisionGates(folder: string, { exportedName }: CollisionFixture): readonly string[] {
  const entries = new Map<string, string>();
  for (const declaration of [`export interface ${exportedName} {\n  readonly key: string;\n}\n`, `export type ${exportedName} = { readonly id: string };\n`]) {
    const file = join(folder, `${randomUUID()}.ts`);
    writeFileSync(file, declaration);
    entries.set(file, `project-${randomUUID()}`);
  }
  return Object.keys(exportCollisions(entries, workspaceCompilerOptions())).includes(exportedName) ? [ENTRY_POINT_COLLISION] : [];
}

test('the recall table holds every Wave 2 BOM item, each with a fixture or what covers it (spec 016 T019)', () => {
  assert.deepEqual(
    RECALL_TABLE.map(({ item }) => item),
    bomItems(),
  );
  for (const { item, fixture, gates, rest } of RECALL_TABLE) {
    assert.equal(fixture === undefined, gates.length === 0, `${item}: a fixture names its gates, and only a fixture does`);
    assert.ok(fixture !== undefined || [NOT_ENFORCED, REVIEW, TYPECHECK].some((account) => rest.startsWith(account)), `${item}: ${rest}`);
  }
});

test('each Wave 2 BOM fixture triggers the gates its row names (spec 016 T019)', async () => {
  const [home, other] = await workspaceManifests();
  assert.ok(home && other, 'the workspace has fewer than two projects');
  const cwd = join(workspaceRoot, home.root);
  const folder = mkdtempSync(join(tmpdir(), 'wave-2-recall-'));
  try {
    const found: { readonly item: string; readonly gates: readonly string[] }[] = [];
    for (const { item, fixture } of RECALL_TABLE) {
      if (fixture !== undefined) {
        found.push({ item, gates: 'file' in fixture ? await lintGates(cwd, fixture, other.project) : collisionGates(folder, fixture) });
      }
    }
    assert.deepEqual(
      found,
      RECALL_TABLE.filter(({ fixture }) => fixture !== undefined).map(({ item, gates }) => ({ item, gates: [...gates].sort() })),
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
