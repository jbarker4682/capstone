# Contract: Node build output (FR-008)

## Files

`dist/{projectRoot}/main.js`, source maps, optional `chunks/`, and `package.json` (see
data-model).

## Deploy and run

```bash
cp -r dist/<projectRoot> <target>
cd <target>
pnpm install --prod --ignore-workspace     # installs exactly the manifest's dependencies
node main.js
```

- Workspace libraries are already inside `main.js`; they never appear in the manifest.
- Running `dist/<projectRoot>/main.js` in place without installing is not supported (external
  packages are not resolvable there).
- Configuration comes from the environment (e.g. `PORT`); the build embeds no environment values.

## Samples (inside the tool)

| Sample | Behavior from build output |
|---|---|
| `service` | `GET /api/greeting?name=Ada` → `200 {"message":"Hello, Ada"}`; `POST /mcp` (Streamable HTTP, stateless) → tool `greet` listed and callable |
| `platform` | prints `stubbed: Hello, platform`, exit 0; with the stub set to fail, prints the error, exit 1 |
