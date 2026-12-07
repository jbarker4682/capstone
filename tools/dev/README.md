# tools-dev

Decides what a local `pnpm dev:up` still has to publish, for the developer bringing the local site up. It hashes each
app's build output, names a dev version from that hash, and writes a gitignored copy of the host registry that points
at those versions.

- **Scope:** The shell scripts start the processes. This project does not start them, and it does not read a secret.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/54406f91-c801-4f4d-befa-387ff87289b3)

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

---

## Usage

From the repo root, after the web and platform apps have been built:

```bash
node tools/dev/bin/dev-stack.js plan --root . --cdn dist/cdn --registry-out .local/dev-up/registry.json
```

The command prints one JSON object. `web[].publish` is true when `dist/cdn/<app-id>/<version>/` is missing.
`web[].publishArgs` is `--host` for the host app and empty otherwise. `platform[].hash` is what a later run compares,
together with the launch settings, with the file a tab wrote. The committed registry is only read.

`dev-stack host-page --version <dev version>` rewrites `dist/cdn/capstone/index.html` from the host template. It does
not copy the version folder. `dev:up` runs it after publish, including when the folder was already there.

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagrams: the one above, which is this project's; this command is a developer script, so it
is not a box on the architecture overview.

### Implemented

- **[One command brings the local site up, another stops its three servers](../../docs/competencies.md#one-command-brings-the-local-site-up-another-stops-its-three-servers):**
  the publish plan and the local registry copy that `pnpm dev:up` uses (#336). Diagram:
  [How it fits together](#how-it-fits-together).

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and
[tools-deploy](../deploy/README.md#terms).
