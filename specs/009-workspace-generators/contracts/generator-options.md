# Contract: generator options

Run as `pnpm nx g tools-workspace-generators:<generator> [options]`. Every generator also accepts `--dry-run`
(Nx built-in) and `--skipInstall` (default `false`). Any validation failure throws before a file is written and
names the problem; the workspace is unchanged.

## `create-web-app`

| Option | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `name` | segment | yes (positional) | | app name; paths `apps/web/ui/<name>/app` and its page `libs/web/pages/<name>` |
| `title` | string | no | Title Case of `name` | display name in the host registry |
| `e2e` | boolean | no | `false` | also create `apps/web/ui/<name>/e2e` |

Errors: invalid segment; app or page path exists; `<name>-app` or `<name>-page` taken; `/capstone/<name>` equals
or overlaps a registry path (overlap: one path inside the other at a `/` boundary, so `/capstone/chat` and
`/capstone/chat/room` overlap, `/capstone/chat` and `/capstone/chatbot` do not).

## `create-platform-app`

| Option | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `name` | segment | yes (positional) | | path `apps/platform/<name>/app` |
| `e2e` | boolean | no | `false` | also create `apps/platform/<name>/e2e` |

## `create-library`

| Option | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `family` | `web` \| `platform` \| `runtime-agnostic` | yes | | decides runtime and allowed layers |
| `group` | segment | yes | | becomes `scope:<group>` (`scope:shared` for `shared`) |
| `name` | segment | yes (positional) | | path `libs/<family>/<group>/<name>` |
| `layer` | string | yes | | must be allowed for the family ([data-model.md](../data-model.md#family-libraries)) |

Errors additionally: a layer not allowed for the family, with the allowed list.

## `create-package`

| Option | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `name` | segment | yes (positional) | | path `packages/<name>`, package `@jrb-capstone/<name>` |
| `description` | string | yes | | published description |
| `runtime` | `browser` \| `node` \| `agnostic` | no | `agnostic` | runtime tag, from which lint and the package build take their environment |

## `create-tooling-project` (unchanged options)

`name` (path under `tools/`), `description`, `skipInstall`. Output identical to today except the added tags
`scope:tooling` and `runtime:node` (FR-005).
