# Contract: boundary rules

The rule table that `tools/lint/src/boundaries/rules.ts` holds (FR-022, FR-022a). An import from project A to
project B is allowed only if every dimension allows A's tag to depend on B's tag. Cycles always fail, between
projects (`@nx/enforce-module-boundaries`) and between files inside a project (`import-x/no-cycle`).

## type

| Tag | May depend on |
|---|---|
| `type:app` | `type:page`, every library layer, `type:package` |
| `type:e2e` | `type:app`, `type:page`, every library layer, `type:package` |
| `type:package` | `type:package` |
| `type:tool` | `type:tool`, `type:contracts`, `type:util`, `type:package` (subject to runtime: not browser-only; never adapters or other layers) |
| web `type:page` | `type:feature`, `type:ui`, `type:data-access`, `type:util`, `type:contracts`, `type:package` |
| web `type:feature` | `type:ui`, `type:data-access`, `type:util`, `type:contracts` (never `type:feature`) |
| web `type:ui` | `type:ui`, `type:util`, `type:contracts` |
| web `type:data-access` | `type:data-access`, `type:util`, `type:contracts` |
| platform `type:api` | `type:application`, `type:domain`, `type:util`, `type:contracts` |
| platform `type:adapters` | `type:adapters`, `type:application`, `type:domain`, `type:util`, `type:contracts` |
| platform `type:application` | `type:domain`, `type:util`, `type:contracts` |
| platform `type:domain` | `type:domain`, `type:util`, `type:contracts` |
| `type:util` | `type:util` |
| `type:contracts` | `type:contracts`, `type:util` |
| every library layer | also `type:package` |

`type:util` and `type:contracts` exist in several families; the runtime dimension keeps a web `util` out of a
platform library and the reverse. No row lists `type:page` except `type:app` and `type:e2e`, and a page shares its
app's scope, so only its own app and that app's e2e project can import it. Feature libraries never import each other:
an app's features combine as folders inside its page, and a feature becomes a library only when a second page
needs it (ADR 0026).

## runtime (for `type:app`, `type:page`, `type:package`, `type:tool`, and library layers)

| Tag | May depend on |
|---|---|
| `runtime:browser` | `runtime:browser`, `runtime:agnostic` |
| `runtime:node` | `runtime:node`, `runtime:agnostic` |
| `runtime:agnostic` | `runtime:agnostic` |

Tools are `runtime:node`, so they may depend on `runtime:node` and `runtime:agnostic` only (never a browser
library such as `design-system`). `type:e2e` is not runtime-constrained: runtime constraints are emitted with
`allSourceTags: [<runtime>, <type>]` for each constrained type, so a `type:e2e` project matches none of them.

## scope

| Tag | May depend on |
|---|---|
| `scope:<x>` | `scope:<x>`, `scope:shared` |
| `scope:shared` | `scope:shared` |
| `scope:tooling` | `scope:tooling`, `scope:shared` |

Scopes are open-ended, and `@nx/enforce-module-boundaries` restricts only tags that appear as a `sourceTag`. So the
scope rows are not a fixed list: when the lint config loads, `tools-lint` reads every workspace project's `nx.tags`
(workspace globs, each `package.json`) and emits one constraint per `scope:*` tag found (`scope:<x>` →
`scope:<x>`, `scope:shared`). A new app or group is covered on its next lint run with no table edit.

## Files

- Every file: `import-x/no-cycle` on relative imports (file-level cycles inside a project).
- Runtime source (`src/**` except tests): the rules above; `type:tool` never allowed.
- `fixtures/**`: the boundary rule is off (samples, not projects); `import-x/no-cycle` applies.
- Config files (`*.config.ts`) and tests (`*.unit.ts(x)`, `tests/**`): the rules above, with
  `type:tool` added to the allowed list of every dimension (type, scope, runtime). Nx requires a dependency to carry
  at least one allowed tag in every matching constraint, so adding it to the type list alone would still refuse a
  tool on scope (`scope:tooling`) and runtime (`runtime:node` from a browser project).

## Messages

A violation is reported at the importing file and line and names the source tag and the tags it may depend on
(Nx's wording, for example `A project tagged with "type:feature" can only depend on libs tagged with "type:ui", …`);
a project cycle names both projects. Tests assert the file, the import, and the refusal, not the text.

## Family layers

`tools-lint` exports the family → allowed layers table (`tools-lint/boundaries`); `tools-workspace-generators`
imports it, so the generators and the rules cannot disagree about which layers exist.

Layer rules apply between projects only. Inside a page (or a platform starter app) folders are not layer-checked;
`import-x/no-cycle` still applies.

## Adding a layer

Add one row for the new tag and add the tag to the rows that may depend on it. No existing row is edited, no
project is retagged; `rules.unit.ts` proves previously allowed pairs stay allowed.
