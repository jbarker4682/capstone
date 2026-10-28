# Contract: shared e2e tooling in `tools-test-e2e`

Replaces `host-e2e/scripts/*` (FR-010a). All paths are relative to the e2e project that runs the bin.

`tools-test-e2e` does not depend on `tools-build` or `tools-deploy`: its bins and `createE2EConfig`'s web server run
`build`, `publish`, `release`, and `serve-cdn` from the e2e project's own install, so every e2e project that uses
`e2e-fixtures`, `e2e-deploy`, or `cdn` declares both (R7).

## Bin `e2e-fixtures`

`e2e-fixtures` — builds every folder under `fixtures/` that holds a `package.json`, with `build web`, outputs in
`dist/{projectRoot}/fixtures/<folder>`. No folders → exits 0. A failing build exits non-zero naming the folder.

## Bin `e2e-deploy`

`e2e-deploy [--config e2e.deploy.json]` — reads the config ([data-model.md](../data-model.md#e2e-deploy-config-e2edeployjson)),
then:
1. empties `dist/reports/{projectRoot}/cdn` (publish never overwrites a version);
2. publishes each `apps[].project` (resolved through the workspace project list) at its own version, then each
   extra version;
3. publishes the built fixtures when `fixtures` is true;
4. publishes `host` with `--host`;
5. releases `registry` into the CDN.

Fails non-zero naming the step and project when a project is unknown, not built, or a publish or release fails.

## `createE2EConfig({ cdn })`

`cdn: { port?: number }` (default `4350`) adds the web server `serve-cdn --dir <cdnDir> --port <port>`, ready on
`/registry.json`, and sets `baseURL`. `webServer` and `cdn` are mutually exclusive (type error if both).
`tools-test-common` exports `cdnDir()` (the project's `dist/reports/{projectRoot}/cdn`).

## `nx.json`

`e2e`: `"parallelism": false` (one e2e target at a time; both suites use fixed ports).
