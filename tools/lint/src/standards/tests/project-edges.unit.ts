import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceManifests } from './workspace/manifests.ts';

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'];
const WORKSPACE_PROTOCOL = 'workspace:';
// Tooling may be taken by any project as a development dependency (standing rules, tooling-only-through-tools)
const TOOLING = 'tools-';

// The approved workspace:* edges between projects, as `<project> -> <dependency>` (contracts/enforcement-matrix.md
// section 4.3): an edge missing here is unapproved coupling, and an entry no longer in any manifest is stale
const APPROVED_PROJECT_EDGES: readonly string[] = [
  'chat-app -> chat-page',
  'chat-app -> design-system',
  'chat-app -> federation-core',
  'chat-app -> web-shared-telemetry',
  'chat-page -> design-system',
  'chat-page -> runtime-agnostic-chat-contracts',
  'chat-page -> runtime-agnostic-shared-telemetry-contracts',
  'chat-page -> web-shared-telemetry',
  'design-system-sample-app -> design-system',
  'design-system-sample-app -> federation-core',
  'host-app -> design-system',
  'host-app -> federation-core',
  'host-app -> web-shared-telemetry',
  'host-e2e -> federation-core',
  'host-e2e -> host-app',
  'platform-audit-app -> platform-shared-chat-data',
  'platform-audit-app -> platform-shared-fin-data',
  'platform-audit-app -> platform-shared-iam-data',
  'platform-audit-app -> platform-shared-logging',
  'platform-audit-app -> platform-shared-postgres',
  'platform-audit-app -> platform-shared-secrets',
  'platform-audit-app -> runtime-agnostic-shared-config',
  'platform-chat-app -> platform-shared-ai',
  'platform-chat-app -> platform-shared-ai-providers',
  'platform-chat-app -> platform-shared-chat-data',
  'platform-chat-app -> platform-shared-fin-data',
  'platform-chat-app -> platform-shared-iam-data',
  'platform-chat-app -> platform-shared-logging',
  'platform-chat-app -> platform-shared-parameters',
  'platform-chat-app -> platform-shared-postgres',
  'platform-chat-app -> platform-shared-secrets',
  'platform-chat-app -> platform-shared-telemetry',
  'platform-chat-app -> platform-shared-tracing',
  'platform-chat-app -> runtime-agnostic-chat-contracts',
  'platform-chat-app -> runtime-agnostic-shared-config',
  'platform-chat-app -> runtime-agnostic-shared-data-contracts',
  'platform-chat-app -> runtime-agnostic-shared-model-contracts',
  'platform-chat-app -> runtime-agnostic-shared-secret-contracts',
  'platform-chat-app -> runtime-agnostic-shared-telemetry-contracts',
  'platform-data-mcp-app -> platform-shared-fin-data',
  'platform-data-mcp-app -> platform-shared-iam-data',
  'platform-data-mcp-app -> platform-shared-logging',
  'platform-data-mcp-app -> platform-shared-postgres',
  'platform-data-mcp-app -> platform-shared-secrets',
  'platform-data-mcp-app -> platform-shared-telemetry',
  'platform-data-mcp-app -> platform-shared-tracing',
  'platform-data-mcp-app -> runtime-agnostic-shared-config',
  'platform-data-mcp-app -> runtime-agnostic-shared-data-contracts',
  'platform-db-migrate-app -> platform-shared-chat-data',
  'platform-db-migrate-app -> platform-shared-fin-data',
  'platform-db-migrate-app -> platform-shared-iam-data',
  'platform-db-migrate-app -> platform-shared-logging',
  'platform-db-migrate-app -> platform-shared-postgres',
  'platform-db-migrate-app -> platform-shared-secrets',
  'platform-db-migrate-app -> platform-shared-telemetry',
  'platform-db-migrate-app -> platform-shared-tracing',
  'platform-db-migrate-app -> runtime-agnostic-shared-config',
  'platform-db-migrate-app -> runtime-agnostic-shared-secret-contracts',
  'platform-shared-ai -> runtime-agnostic-shared-config',
  'platform-shared-ai -> runtime-agnostic-shared-model-contracts',
  'platform-shared-ai -> runtime-agnostic-shared-secret-contracts',
  'platform-shared-ai-providers -> @jrb-capstone/ai-models',
  'platform-shared-ai-providers -> platform-shared-secrets',
  'platform-shared-ai-providers -> platform-shared-tracing',
  'platform-shared-ai-providers -> runtime-agnostic-shared-config',
  'platform-shared-ai-providers -> runtime-agnostic-shared-model-contracts',
  'platform-shared-ai-providers -> runtime-agnostic-shared-secret-contracts',
  'platform-shared-chat-data -> platform-shared-iam-data',
  'platform-shared-chat-data -> platform-shared-logging',
  'platform-shared-chat-data -> platform-shared-postgres',
  'platform-shared-chat-data -> runtime-agnostic-shared-data-contracts',
  'platform-shared-fin-data -> platform-shared-iam-data',
  'platform-shared-fin-data -> platform-shared-logging',
  'platform-shared-fin-data -> platform-shared-postgres',
  'platform-shared-fin-data -> runtime-agnostic-shared-data-contracts',
  'platform-shared-iam-data -> platform-shared-logging',
  'platform-shared-iam-data -> platform-shared-postgres',
  'platform-shared-iam-data -> platform-shared-secrets',
  'platform-shared-iam-data -> runtime-agnostic-shared-data-contracts',
  'platform-shared-iam-data -> runtime-agnostic-shared-secret-contracts',
  'platform-shared-logging -> platform-shared-tracing',
  'platform-shared-parameters -> runtime-agnostic-shared-config',
  'platform-shared-postgres -> platform-shared-tracing',
  'platform-shared-secrets -> runtime-agnostic-shared-config',
  'platform-shared-secrets -> runtime-agnostic-shared-secret-contracts',
  'platform-shared-telemetry -> platform-shared-tracing',
  'runtime-agnostic-chat-contracts -> runtime-agnostic-shared-data-contracts',
  'runtime-agnostic-shared-model-contracts -> @jrb-capstone/ai-models',
  'runtime-agnostic-shared-model-contracts -> runtime-agnostic-shared-config',
  'runtime-agnostic-shared-model-contracts -> runtime-agnostic-shared-secret-contracts',
  'runtime-agnostic-shared-secret-contracts -> runtime-agnostic-shared-config',
  'tools-deploy -> federation-core',
  'tools-infra -> @jrb-capstone/ai-models',
  'tools-review -> @jrb-capstone/ai-models',
  'tools-workspace-generators -> federation-core',
  'web-shared-telemetry -> runtime-agnostic-shared-telemetry-contracts',
];

test('every workspace dependency edge between projects is approved, and every approved edge exists (spec 016 T018)', async () => {
  const manifests = await workspaceManifests();
  const projects = new Set(manifests.map(({ project }) => project));
  const edges = new Set<string>();
  for (const { project, manifest } of manifests) {
    for (const field of DEPENDENCY_FIELDS) {
      const declared: unknown = manifest[field];
      const dependencies = typeof declared === 'object' && declared !== null ? Object.entries(declared) : [];
      for (const [dependency, version] of dependencies) {
        const isWorkspace = typeof version === 'string' && version.startsWith(WORKSPACE_PROTOCOL);
        if (isWorkspace && projects.has(dependency) && !dependency.startsWith(TOOLING)) {
          edges.add(`${project} -> ${dependency}`);
        }
      }
    }
  }
  assert.deepEqual([...edges].sort(), [...APPROVED_PROJECT_EDGES].sort());
});
