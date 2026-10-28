import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { assertTags, depConstraints, type DepConstraint, type FileSet, type TaggedProject } from '../constraints.ts';

// Nx's documented matching for depConstraints: every constraint whose source tags the importer carries must
// list at least one of the imported project's tags; an importer matching no constraint may import nothing.
function allows(constraints: DepConstraint[], from: readonly string[], to: readonly string[]): boolean {
  const matching = constraints.filter((constraint) =>
    'sourceTag' in constraint ? from.includes(constraint.sourceTag) : constraint.allSourceTags.every((tag) => from.includes(tag)),
  );
  return matching.length > 0 && matching.every((constraint) => constraint.onlyDependOnLibsWithTags.some((tag) => to.includes(tag)));
}

const tags = (scope: string, type: string, runtime: string): string[] => [`scope:${scope}`, `type:${type}`, `runtime:${runtime}`];

// The quickstart §4 projects, tagged as the generators and R5 tag them
const P = {
  thread: tags('demo', 'feature', 'browser'),
  thread2: tags('demo', 'feature', 'browser'),
  store: tags('demo', 'domain', 'node'),
  adapters: tags('demo', 'adapters', 'node'),
  ids: tags('demo', 'util', 'agnostic'),
  otherWeb: tags('other', 'ui', 'browser'),
  otherTypes: tags('other', 'contracts', 'agnostic'),
  demoPage: tags('demo', 'page', 'browser'),
  otherPage: tags('other', 'page', 'browser'),
  demoApp: tags('demo', 'app', 'browser'),
  demoE2e: tags('demo', 'e2e', 'node'),
  ui: tags('demo', 'ui', 'browser'),
  agnosticPackage: tags('shared', 'package', 'agnostic'),
  nodePackage: tags('shared', 'package', 'node'),
  toolsDeploy: tags('tooling', 'tool', 'node'),
  toolsBuild: tags('tooling', 'tool', 'node'),
  federationCore: tags('shared', 'contracts', 'agnostic'),
  designSystem: tags('shared', 'ui', 'browser'),
  ollama: tags('shared', 'adapters', 'node'),
  newA: tags('a', 'util', 'browser'),
  newB: tags('b', 'util', 'browser'),
  chatDomain: tags('chat', 'domain', 'node'),
  chatAdapters: tags('chat', 'adapters', 'node'),
  chatApplication: tags('chat', 'application', 'node'),
  platformUtil: tags('chat', 'util', 'node'),
  sharedUtil: tags('shared', 'util', 'agnostic'),
  webUtil: tags('shared', 'util', 'browser'),
};

const projects: TaggedProject[] = Object.entries(P).map(([name, projectTags]) => ({ name, tags: projectTags }));
const constraints = (files: FileSet = 'source'): DepConstraint[] => depConstraints(projects, files);

describe('depConstraints: quickstart §4 rows the table decides (T034)', () => {
  const cases: [string, readonly string[], readonly string[], boolean, FileSet?][] = [
    ['web feature → platform domain (runtime)', P.thread, P.store, false],
    ['platform domain → adapters (layer)', P.store, P.adapters, false],
    ['web feature → agnostic util', P.thread, P.ids, true],
    ['web feature → another scope (scope)', P.thread, P.otherWeb, false],
    ['web feature → another scope’s contracts (scope)', P.thread, P.otherTypes, false],
    ['feature → feature in the same scope (layer)', P.thread, P.thread2, false],
    ['page → feature', P.demoPage, P.thread, true],
    ['feature → page (layer)', P.thread, P.demoPage, false],
    ['another app’s page → page (scope and layer)', P.otherPage, P.demoPage, false],
    ['e2e → its browser app (e2e not runtime-constrained)', P.demoE2e, P.demoApp, true],
    ['e2e → its page', P.demoE2e, P.demoPage, true],
    ['package → library (package)', P.agnosticPackage, P.thread, false],
    ['feature → agnostic package', P.thread, P.agnosticPackage, true],
    ['package → package', P.agnosticPackage, P.agnosticPackage, true],
    ['tools-deploy → federation-core', P.toolsDeploy, P.federationCore, true],
    ['tool → design-system (runtime)', P.toolsDeploy, P.designSystem, false],
    ['tool → ollama adapters (layer)', P.toolsDeploy, P.ollama, false],
    ['new scope → another new scope (scope)', P.newA, P.newB, false],
    ['app → its page', P.demoApp, P.demoPage, true],
    ['library → app (layer)', P.thread, P.demoApp, false],
    ['package → app (layer)', P.agnosticPackage, P.demoApp, false],
    ['adapters → domain', P.chatAdapters, P.chatDomain, true],
    ['domain → adapters (layer)', P.chatDomain, P.chatAdapters, false],
    ['ui → ui', P.ui, P.ui, true],
    ['web feature → node package (runtime)', P.thread, P.nodePackage, false],
    ['page → node package (runtime)', P.demoPage, P.nodePackage, false],
    ['chat adapters → ollama adapters (shared scope)', P.chatAdapters, P.ollama, true],
    ['chat domain → ollama adapters (layer)', P.chatDomain, P.ollama, false],
    ['chat application → ollama adapters (layer)', P.chatApplication, P.ollama, false],
    ['platform domain → platform util', P.chatDomain, P.platformUtil, true],
    ['platform util → agnostic util', P.platformUtil, P.sharedUtil, true],
    ['platform util → browser util (runtime)', P.platformUtil, P.webUtil, false],
    ['runtime source → tool', P.thread, P.toolsBuild, false],
    ['app → app (layer)', P.demoApp, P.demoApp, false],
    ['config or test → tool', P.thread, P.toolsBuild, true, 'files'],
    ['browser app config → tool (scope and runtime too)', P.demoApp, P.toolsBuild, true, 'files'],
    ['package config → tool', P.agnosticPackage, P.toolsBuild, true, 'files'],
  ];

  for (const [name, from, to, expected, files] of cases) {
    test(`${name}: ${expected ? 'allowed' : 'refused'}`, () => {
      assert.equal(allows(constraints(files), from, to), expected);
    });
  }
});

describe('depConstraints: generated scopes', () => {
  test('a scope new to the workspace gets a constraint with no table edit', () => {
    const generated = depConstraints([...projects, { name: 'fresh', tags: tags('fresh', 'util', 'agnostic') }], 'source');
    assert.ok(generated.some((constraint) => 'sourceTag' in constraint && constraint.sourceTag === 'scope:fresh'));
    assert.equal(allows(generated, tags('fresh', 'util', 'agnostic'), P.sharedUtil), true);
    assert.equal(allows(generated, tags('fresh', 'util', 'agnostic'), P.ids), false);
  });
});

describe('assertTags', () => {
  test('accepts one known tag per dimension', () => {
    assert.doesNotThrow(() => assertTags(projects));
  });

  test('refuses a project with two scope tags, naming it', () => {
    assert.throws(() => assertTags([{ name: 'twice', tags: ['scope:a', 'scope:b', 'type:util', 'runtime:node'] }]), /twice needs exactly one scope:\* tag, has 2/);
  });

  test('refuses a misspelled type', () => {
    assert.throws(() => assertTags([{ name: 'typo', tags: tags('a', 'feture', 'browser') }]), /typo has type:feture, which the boundary rules do not define/);
  });

  test('refuses a missing runtime tag', () => {
    assert.throws(() => assertTags([{ name: 'bare', tags: ['scope:a', 'type:util'] }]), /bare needs exactly one runtime:\* tag, has 0/);
  });
});
