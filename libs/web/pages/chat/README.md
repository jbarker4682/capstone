# chat-page

The UI of [`chat-app`](../../../../apps/web/ui/chat/app), shown by the host at
`/capstone/chat`. The app only mounts this page; everything the user sees starts here.

## Features

Put each feature of this app in its own folder: `src/features/<feature>/`, with its unit tests in
`src/features/<feature>/tests/`. The page composes them.

- Layer rules (feature, ui, data-access, util) apply between projects, not between folders inside this
  page, so features here may use each other.
- Import cycles between files still fail lint.
- When a second app needs a feature, move it, with every library it depends on, to
  `libs/web/shared/<name>` (`scope:shared`), created with
  `pnpm nx g tools-workspace-generators:create-library`. Features never import another app's page.
