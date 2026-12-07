# tools-deploy

Publishes built web apps to a CDN folder or the demo's S3 bucket and makes versions live, and dry-runs package
publishing for `nx release`. Six bins, used by app, e2e, and package projects and the deploy workflow; no build
happens here (that is `tools-build`).

- **Publish and release:** Publishing (artifacts) and releasing (what users see) are separate commands, so a publish
  can never change the live site. Rolling back is releasing a registry that points at the previous version.

| Bin | Does | Never does |
|---|---|---|
| `publish` | copies a build into `<cdn>/<app-id>/<version>/` | overwrite an existing version |
| `release` | validates a registry document and copies it to `<cdn>/registry.json` | build or upload code |
| `serve-cdn` | serves a CDN folder locally (dev and e2e) | run anywhere but `127.0.0.1` |
| `publish-package` | `--dry-run`: packs a package and prints its files and manifest | run `pnpm publish`, contact a registry, or read credentials |
| `publish-s3` | uploads builds to the S3 bucket under `<app-id>/<version>-<suffix>/` | write `capstone/index.html` or `registry.json`, or overwrite a version |
| `release-s3` | makes a registry (and host page) live through CloudFront, with a snapshot to roll back to | upload code |

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/acb7cbe5-e4dc-4207-b62f-2a07ad88fd95)

```mermaid
flowchart LR
  build(["dist/(projectRoot)/ from tools-build"]) --> publish["publish (publish.ts)"]
  publish -->|"*.js + mf-manifest.json"| version[("(cdn)/(app-id)/(version)/")]
  publish -->|"--host: renderHostPage"| page[("(cdn)/capstone/index.html")]
  registryFile["registry file (--registry)"] --> release["release (release.ts)"]
  release -->|"parseRegistry (federation-core)<br/>+ local locations published?"| version
  release --> live[("(cdn)/registry.json")]
  serve["serve-cdn: createCdnServer (serve.ts)"] --> version
  serve --> page
  serve --> live
  serve -->|"--route (parseRoutes, forwardTo)"| api(["routed server, prefix removed"])
  browser([browser]) --> serve
```

---

## Usage

```jsonc
// <app>/package.json
{
  "scripts": {
    "publish": "publish",                          // host: "publish --host"
    "release": "release --registry registry/local.json"
  },
  "devDependencies": { "tools-deploy": "workspace:*" }
}
```

`pnpm nx run <app>:publish` (not cached; depends on `build`), then `pnpm nx run host-app:release`,
then `serve-cdn` and open `http://127.0.0.1:4300/capstone`.

---

## `publish [--cdn <dir>] [--version <v>] [--host]`

- Copies only what a browser fetches from `dist/{projectRoot}/`: `*.js` and `mf-manifest.json`.
- App id: the package name with characters outside `[a-zA-Z0-9-]` replaced by `-` (`host-app`); version: `package.json` `version` (`--version` is for test fixtures that
  publish one build twice).
- `--host` also writes `<cdn>/capstone/index.html` from the project's `page/index.html`, filling in
  the host bundle's version folder and the registry URL (`/registry.json`).
- `<cdn>` defaults to `<workspace>/dist/cdn`.

---

## `release --registry <file> [--cdn <dir>]`

Validates the document with `federation-core`'s `parseRegistry` and refuses entries whose local
`location` has not been published, then writes `<cdn>/registry.json`.

---

## `serve-cdn [--dir <cdn>] [--port <n>] [--route <prefix>=<url>]...`

Default port 4300. `/capstone` and `/capstone/*` serve the host page; every file is sent with
`access-control-allow-origin: *`; version folders are cached as immutable for a year,
`registry.json` for 60 seconds. Agents never run it in the foreground (AGENTS.md §2).

`--route` stands in for the environment's gateway, so a micro-frontend reaches its API on the page's own origin
(spec 011 research R6). A path equal to `<prefix>` or under `<prefix>/` is forwarded to `<url>` without the prefix
(`/api/chat/turns` → `<url>/turns`), keeping the method, query, headers (including `x-request-id`), and body;
`Host` names the target and connection-only headers are dropped.

Routes are matched before files, longest prefix first. An unreachable target, or one silent for 150 s, answers
`502 {"error":"bad_gateway"}`. A prefix must start with `/`, must not be `/capstone` or under it, and must not repeat;
an invalid `--route` stops the server at start.

---

## `publish-package --dry-run`

A package's `nx-release-publish` script, which `pnpm nx release --dry-run --yes` runs after the package's
`package-check`. `pnpm pack` into a temporary folder (pnpm replaces `workspace:` ranges, as on publish), prints the
tarball's file list and `package.json`, and deletes the tarball. Without `--dry-run` it refuses: real publishing
is not enabled until #184.

`src/release/version-actions.cjs` re-exports `@nx/js`'s version actions for `nx.json`
`release.version.versionActions` (CommonJS on purpose: spec 009 research R12).

---

## `publish-s3 --project <dir>... --version-suffix <s> [--bucket <name>] [--allow-existing]`

The demo's upload (spec 013 contract AWS 6.1). Stages each project with `publish` into
`dist/tools/deploy/s3-staging/`, then uploads every file to `<app-id>/<version>-<suffix>/` with
`Cache-Control: public, max-age=31536000, immutable` and its content type. The host's rendered page goes to
`host-app/<version>-<suffix>/index.html`, never to the live `capstone/index.html`.

Every version is checked first: one already in the bucket refuses the whole upload unless `--allow-existing`. The
`tools-deploy:publish-s3` target passes the host, chat and design-system sample apps and builds them first. `--bucket`
defaults to `CdnBucketName` in `dist/tools/infra/cdk-outputs.json`.

---

## `release-s3 (--registry <file> --version-suffix <s> | --registry-override <app>=<version>... | --restore <dir>)`

The demo's release (contract AWS 6.2); the only command that writes the live entry points. `--bucket`,
`--distribution-id` and `--cloudfront-url` default to the stack outputs file.

- `--registry <file> --version-suffix <s>`: each same-origin location `/<app-id>/<v>/` becomes `/<app-id>/<v>-<s>/`;
  the host page released is `host-app`'s package version plus the suffix. The registry's `auth` is the stack output
  `HostAuth` from the stack outputs file, copied without reading it (spec 014 T014): the host's sign-in option and
  its settings. With no `HostAuth`, or one that is not JSON or not `{ kind, settings }`, nothing is released.
- `--registry-override chat-app=0.0.1-git-abc1234` (repeat it for more apps): a pointer rollback applied to the live
  `registry.json`, which keeps its `auth`; ids are the S3 folder names; `host-app` picks the host page, and without
  it the live page stays.
  Pairs, not JSON, because Nx drops the double quotes from a JSON argument it forwards after `--`.
- `--restore <dir>`: puts back a snapshot (the automatic rollback when the smoke test fails).

Every form but `--restore` first saves the live `registry.json` and `capstone/index.html` into `--snapshot <dir>`
(default `dist/tools/deploy/previous/`), listing the absent ones in `absent.json`.

Then it checks that every same-origin `mf-manifest.json` and the host page exist (refusing before any write), copies
the host page to `capstone/index.html` with new headers (`MetadataDirective: REPLACE`, `max-age=0, must-revalidate`),
uploads `registry.json` with the same `Cache-Control`, invalidates `/registry.json` and `/capstone/index.html`, and
polls the edge every 2 s for up to 60 s until it serves the released registry.

`--restore` uploads what the snapshot saved, deletes what it lists as absent, invalidates and polls (for a 404 when
there was no registry).

S3 keys have no leading slash (`registry.json`); CloudFront paths do (`/registry.json`). S3, CloudFront and the
edge fetch sit behind `CdnStore` and `Edge` (`src/cdn-store.ts`), so the tests use an in-memory bucket.

---

## Errors

One line on stderr, exit code 1. Messages and full behavior:
[`specs/007-shell-registry/contracts/deploy-cli.md`](../../specs/007-shell-registry/contracts/deploy-cli.md).

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above and the
[architecture overview](../../docs/competencies.md#architecture-overview-c4-container-level).

- **Decisions:** [ADR 0018](../../docs/adrs/records/frontend-and-federation/0018-registry-and-immutable-releases.md)
  (registry and immutable releases) · [ADR 0062](../../docs/adrs/records/cloud-and-delivery/0062-aws-demo-hosting.md)
  (the AWS hosting) · [ADR 0065](../../docs/adrs/records/cloud-and-delivery/0065-github-actions-ci-and-cd.md) (the
  deploy workflow that runs these commands)

### Implemented

- **[Immutable releases behind a registry pointer](../../docs/competencies.md#immutable-releases-behind-a-registry-pointer):**
  micro-frontend publishing to immutable version folders and release through a registry pointer (local CDN), spec 007.
- **[Publish host and remotes to CloudFront + S3, same-origin API routing](../../docs/competencies.md#publish-host-and-remotes-to-cloudfront--s3-same-origin-api-routing)**
  and **[Rollback by moving the registry pointer](../../docs/competencies.md#rollback-by-moving-the-registry-pointer):**
  the same for the AWS demo: S3 upload, CloudFront release with a pre-release snapshot and restore (spec 013, tested
  with an in-memory bucket). Run against AWS: versions `0.0.1-git-0b7a98c` and `0.0.1-git-2b094d0` released, then a
  pointer rollback of `chat-app` to the first, served by the edge in 1.19 s.
- **[Login as a predefined demo user (Amazon Cognito)](../../docs/competencies.md#login-as-a-predefined-demo-user-amazon-cognito):**
  the registry part: the demo release carries the host's sign-in option, as `release-s3 --registry` copies the stack
  output `HostAuth` into `registry.json`'s `auth`, unread, and refuses without it (spec 014, #310). Diagram: the
  [architecture overview](../../docs/competencies.md#architecture-overview-c4-container-level).

### Planned

- **Real package publishing:** through `nx release` (#184).

---

## Terms

- **Publish vs. release:** uploading an immutable `<app-id>/<version>/` artifact prefix vs. updating `registry.json`
  (and invalidating CloudFront) to make that version live.
- **Pre-release snapshot:** copies of the live `registry.json` and host page captured before a release so pointer
  rollback can restore both.

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and
[micro-frontends architecture](../../docs/architecture/micro-frontends.md#terms).
