# Data model: Workspace generators

Entities from [spec.md](./spec.md) Key Entities, with the fields and rules the generators and the boundary rule
use. Names and tags per kind: [research.md](./research.md) R2.

## Project kind

| Field | Values | Rule |
|---|---|---|
| kind | `web-app`, `page`, `platform-app`, `library`, `package`, `tool` | one generator per kind (FR-001); `create-web-app` writes the app and its page together (FR-007a) |
| root | derived path | must match a `pnpm-workspace.yaml` glob; must not hold a `package.json` (FR-002) |
| packageName | derived | unique across workspace projects (FR-002) |
| targets | per kind, see [contracts/generated-projects.md](./contracts/generated-projects.md) | all pass on first run (FR-004) |
| tags | exactly one `scope:*`, one `type:*`, one `runtime:*` | FR-005 |
| license | `UNLICENSED` (private) or `MIT` (packages, not private) | FR-006, FR-020 |

## Name segment

- Pattern `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`; one path segment; used for `name` and `group`.
- Rejected before any write: uppercase, leading digit, `/`, consecutive or trailing `-`, empty.

## Family (libraries)

| Family | Runtime tag | Allowed layers |
|---|---|---|
| `web` | `runtime:browser` | `feature`, `ui`, `data-access`, `util` |
| `platform` | `runtime:node` | `domain`, `application`, `adapters`, `api`, `util` |
| `runtime-agnostic` | `runtime:agnostic` | `contracts`, `util` |

`runtime:agnostic` means ECMAScript plus the globals Node and browsers both provide (the `globals` package's
`shared-node-browser` set, e.g. `URL`, `URLSearchParams`, `TextEncoder`), with no DOM-only or Node-only API. The
`runtime:*` tag is the one declaration of where a project runs: `tools-lint` refuses, in runtime source, every Node
or browser global the runtime lacks (`no-restricted-globals`), and `build package` takes its Rolldown platform from
it (ADR 0030). TypeScript has no
matching lib, so lint is the check.

A family/layer pair outside this table is rejected with the allowed list (FR-015). The table lives in
`tools-lint` (`tools-lint/boundaries`) and the generators import it (FR-022a). The platform family has a
`util` layer like the web family: cross-cutting helpers (such as logging) that every platform layer may import and
that import only other `util` libraries. The logging library is `platform`/`shared`/`util`.

The web group `pages` is reserved: `libs/web/pages/` holds pages, so `create-library --family web --group pages`
is refused, naming the reason. A group that matches a family or layer name is refused too (no value in two naming
dimensions).

Pages are not a `create-library` layer: `create-web-app` writes each page at `libs/web/pages/<name>` (package
`<name>-page`, `type:page`, `runtime:browser`), one per web app. A page's own features are folders inside it; a
feature needed by a second app (another scope) moves, with every library it depends on, to
`libs/web/shared/<name>` (`scope:shared`); `libs/web/<app>/…` stays private to its app.

## Group and scope

- `scope:<group>` for libraries; `scope:shared` when the group is `shared` (any family).
- Apps, their pages, and their e2e projects: `scope:<name>` (a page takes its app's scope, not `pages`). Packages: `scope:shared`. Tools: `scope:tooling` (may depend on `scope:tooling` and `scope:shared` only).

## Tags and the rule set

- **Tag**: `<dimension>:<value>`, dimension ∈ {`scope`, `type`, `runtime`}.
- **Rule row**: `{ tag, mayDependOn: tag[] }` per dimension; an import is allowed only when every dimension allows
  it. Rows live in one file (FR-022a); `depConstraints` are generated from them.
- **Cycle**: any cycle in the project graph fails lint, and so does any import cycle between files inside a project
  (graph properties, no state).

## Registry entry (host local registry)

`{ id, name, path, location, description? }` appended to `apps/web/ui/host/app/registry/local.json`:
`id = <name>`, `path = /capstone/<name>`, `location = /<name>-app/0.0.1/`. Invariant: no two entries' paths are equal
or prefixes of each other (validated before writing; FR-008, edge case).

## e2e deploy config (`e2e.deploy.json`)

| Field | Type | Meaning |
|---|---|---|
| `apps` | `{ project: string, versions?: string[] }[]` | workspace app projects to publish (default version from their `package.json`; extra versions published too) |
| `fixtures` | `boolean` | publish every built folder under `fixtures/` (default `false`) |
| `host` | `string` | the host app project, published with `--host` |
| `registry` | `string` | registry file to release, relative to the e2e project |

Details: [contracts/e2e-tooling.md](./contracts/e2e-tooling.md).

## Package metadata

Fields required in a package's `package.json` (FR-017): `name` (scoped), `version`, `description`, `license: "MIT"`,
`repository`, `type: "module"`, `exports` (with `types`), `sideEffects`, `engines.node`, `files`,
`files: ["dist"]`, `publishConfig.access: "public"`, no `private`; `exports` and `types` point into `./dist`. Plus `LICENSE`, `README.md`, and
`api/<name>.api.md`. Release state: `version` and `CHANGELOG.md`, changed only by a non-dry-run release (none in
this spec).

## Platform app configuration

| Variable | Type | Default | Invalid when |
|---|---|---|---|
| `PORT` | integer 1–65535 | 3000 | not an integer or out of range |
| `SHUTDOWN_TIMEOUT_MS` | integer ≥ 0 | 10000 | not a non-negative integer |
| `LOG_LEVEL` | `debug`, `info`, `warn`, `error` | `info` | any other value |

All invalid values are reported together; the app exits 1 before listening.

## Log line (logging library)

One JSON object per line: `time` (ISO 8601), `level`, `name`, `message`, `requestId` (inside a request context),
plus caller fields. Lines below the configured level are dropped.

## Platform app lifecycle

`starting` → (config invalid) `exit 1` | `listening` → (stop signal) `draining` → (in-flight done) `exit 0` |
(timeout) `exit 1`.
