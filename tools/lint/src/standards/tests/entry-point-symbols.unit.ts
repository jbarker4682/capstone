import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { workspaceRoot } from '@nx/devkit';
import { workspaceCompilerOptions } from './workspace/compiler-options.ts';
import { exportCollisions } from './workspace/export-collisions.ts';
import { sourceEntries, workspaceManifests } from './workspace/manifests.ts';

// The consumable projects (contracts/enforcement-matrix.md section 4.1): apps are entry points of their own, not imported
const CONSUMABLE = /^(libs|packages|tools)\//;

// Names that two or more projects already export, each with the projects that export it: Batch G code hygiene (#19)
// removes them. The table is exact both ways: a new collision fails, and so does an entry that no longer collides.
const CHAT_AND_DATA_CONTRACTS = ['runtime-agnostic-chat-contracts', 'runtime-agnostic-shared-data-contracts'];
const DOMAIN_LIBRARIES = ['platform-shared-fin-data', 'platform-shared-iam-data'];
const TEST_COMMON_AND_ISOLATED = ['tools-test-common', 'tools-test-isolated'];
const KNOWN_LEGACY_COLLISIONS: Readonly<Record<string, readonly string[]>> = {
  ActionRule: CHAT_AND_DATA_CONTRACTS,
  Env: ['platform-shared-telemetry', 'runtime-agnostic-shared-config'],
  FailureFields: DOMAIN_LIBRARIES,
  FieldMetadata: CHAT_AND_DATA_CONTRACTS,
  GenerateOptions: TEST_COMMON_AND_ISOLATED,
  MessageDescriptor: CHAT_AND_DATA_CONTRACTS,
  MessageValue: CHAT_AND_DATA_CONTRACTS,
  Messages: CHAT_AND_DATA_CONTRACTS,
  Override: TEST_COMMON_AND_ISOLATED,
  Page: ['design-system', 'tools-test-e2e'],
  RandomSource: TEST_COMMON_AND_ISOLATED,
  ReadableSpan: ['platform-shared-telemetry', 'tools-observability'],
  checkActionRules: CHAT_AND_DATA_CONTRACTS,
  datasetMetadata: ['platform-shared-iam-data', 'runtime-agnostic-shared-data-contracts'],
  failureFields: DOMAIN_LIBRARIES,
  fieldMessageKeys: CHAT_AND_DATA_CONTRACTS,
  fieldMessages: CHAT_AND_DATA_CONTRACTS,
  fieldRefusal: CHAT_AND_DATA_CONTRACTS,
  fieldSchema: CHAT_AND_DATA_CONTRACTS,
  formatDefault: CHAT_AND_DATA_CONTRACTS,
  generate: TEST_COMMON_AND_ISOLATED,
  integer: ['platform-shared-iam-data', 'runtime-agnostic-shared-config'],
  messageDescriptor: CHAT_AND_DATA_CONTRACTS,
  randomSource: TEST_COMMON_AND_ISOLATED,
  ruleMessageKeys: CHAT_AND_DATA_CONTRACTS,
  ruleMessages: CHAT_AND_DATA_CONTRACTS,
  todayIn: CHAT_AND_DATA_CONTRACTS,
};

// Every declared TypeScript entry point (root and subpaths) of a consumable project, by file, with its project
async function entryPoints(): Promise<ReadonlyMap<string, string>> {
  const manifests = (await workspaceManifests()).filter(({ root }) => CONSUMABLE.test(root));
  return new Map(
    manifests.flatMap(({ project, root, manifest }) => [...sourceEntries(manifest).values()].map((target) => [join(workspaceRoot, root, target), project])),
  );
}

test('no two workspace projects export the same name, past the known legacy collisions (spec 016 T018)', async () => {
  assert.deepEqual(exportCollisions(await entryPoints(), workspaceCompilerOptions()), KNOWN_LEGACY_COLLISIONS);
});
