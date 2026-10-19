# Contract: micro-frontend (supersedes spec 005 contracts/micro-frontend.md for web apps)

## Build output (`build web`)

JavaScript plus the federation manifest: `main.js`, `remoteEntry.js`, `mf-manifest.json`,
`chunks/*.js`. No HTML, CSS, images, or other files (post-build check). Host-independent
(`publicPath: auto`): publish the folder unchanged to any location.

- Federation name: the package name with non-`[a-zA-Z0-9_]` characters replaced by `_`.
- Exposes `./mount` = the build entry (`src/main.tsx` by default).
- Shared libraries = `peerDependencies` (singleton, `requiredVersion` = the peer range; subpaths
  such as `react/jsx-runtime` included). Regular `dependencies` are bundled, not shared.
- `build.config.ts` `chunks` groups unchanged. A group may load several files.

## Entry module

`mount(container, props)` / `unmount(container)` with `MountProps` from `micro-frontend`
(`basePath`, `path`, `navigate`, `onError`). Types: `import type { MicroFrontendModule } from 'micro-frontend'`.

## Obligations (unchanged from spec 005, plus)

- Render only inside `container`; styles scoped and removed on unmount; `unmount` of a never-mounted
  container is a no-op.
- Use `props.basePath` as the router base; use `props.navigate` for links outside `basePath`.
- Report fatal errors through `props.onError`; handle the rest with own error boundaries.
- Do not read or change state outside `container` except the URL (through routing).

## Loading (shell side)

Through `@module-federation/runtime`: `registerRemotes([{ name, entry: location + 'mf-manifest.json' }])`,
`loadRemote(name + '/mount')`. A federated `main.js` must not be imported directly.
