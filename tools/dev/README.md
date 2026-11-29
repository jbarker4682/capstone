# tools-dev

Decides what a local `pnpm dev:up` still has to publish. It hashes each app's build output, names a dev version from that hash, and writes a gitignored copy of the host registry that points at those versions. The shell scripts start the processes. This project does not start them, and it does not read a secret.

## Terms

- **Dev version, publish, release, committed registry, host app, micro-frontend:** see the [glossary](../../docs/glossary.md).
- **Build output:** the files `build` wrote under `dist/{project folder}`.

## How it fits together

```mermaid
flowchart LR
  build(["dist/(project folder)/"]) --> hash["hashDirectory"]
  hash --> version["dev version: package version + -dev. + hash"]
  version --> skip{"folder already in dist/cdn?"}
  skip -->|yes| leave["leave the folder"]
  skip -->|no| publish["publish --version"]
  committed["registry/local.json"] --> rewrite["rewriteLocations"]
  version --> rewrite
  rewrite --> local[".local/dev-up/registry.json"]
  local --> release["release"]
  publish --> release
```

## Usage

From the repo root, after the web and platform apps have been built:

```bash
node tools/dev/bin/dev-stack.js plan --root . --cdn dist/cdn --registry-out .local/dev-up/registry.json
```

The command prints one JSON object. `web[].publish` is true when `dist/cdn/<app-id>/<version>/` is missing. `web[].publishArgs` is `--host` for the host app and empty otherwise. `platform[].hash` is what a later run compares, together with the launch settings, with the file a tab wrote. The committed registry is only read.

`dev-stack host-page --version <dev version>` rewrites `dist/cdn/capstone/index.html` from the host template. It does not copy the version folder. `dev:up` runs it after publish, including when the folder was already there.

## Competencies

Rows in [docs/competencies.md](../../docs/competencies.md). This command is a developer script, so it is not a box on the architecture overview. The diagram above is this project's.

- Implemented:
  - One command brings the local site up, and another stops its three servers: 12-1
    ([diagram](#how-it-fits-together); the row of the same name in
    [12. Leadership and process](../../docs/competencies.md#12-leadership-and-process), #336).
- Planned:
  - None.
