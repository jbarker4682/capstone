# 0110. Language models in a published `@jrb-capstone/ai-models` package, packages read from source in the workspace, and `tools/review`'s entry module named `review-cli.ts`

- Status: Accepted
- Date: 2026-12-19
- Source: #55; the owner's decisions of 2026-12-19 in the issue's hand-off; the agreed three-agent plan
  `specs/016-enforceable-agentic-standards/issues/55-ai-models-package-and-review-refactor/reviews/plan/`
  (`07-gemini.md`, `08-claude.md`, `09-grok.md`, private `capstone-governance-logs`); amends
  [0088](0088-ai-library-providers-and-models.md),
  [0027](../workspace-and-boundaries/0027-package-standards-and-license.md),
  [0105](../tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md),
  [0107](../workspace-and-boundaries/0107-react-component-and-icon-filenames.md) and
  [0085](../testing-and-quality/0085-coverage-counts-code-with-logic.md)

## Context

- [0088](0088-ai-library-providers-and-models.md) put the model modules in a library,
  `runtime-agnostic-shared-ai-models` (`type:contracts`). `tools/review` names models of its own (Grok 4.7, Gemini 4
  Argon, Claude Opus 5.5) with their effort levels, and `tools/infra` writes the demo's model name as a string. A tool
  may not import a library (`tooling-only-through-tools` in the
  [standing rules](../../../ai-workflow/standing-rules.md)), so each kept its own copy. Under that rule a package
  (`type:package`) is the one kind of project that both tools and libraries may import. Lint still lets a tool read
  `type:contracts` and `type:util` libraries (`tools/lint/src/boundaries/rules.ts:20`) until Batch G (#19) tightens it.
- The standing rules listed `ModelSpec` (the filler suffix `*Spec`) and `ProviderModel` as names to fix: `Model`
  standing alone means an AI language model and is written `LanguageModel`.
- [0027](../workspace-and-boundaries/0027-package-standards-and-license.md) had workspace consumers read a package from
  its built `dist/`, and [0105](../tooling-and-build/0105-editor-source-resolution-via-custom-conditions.md) kept
  packages `dist`-only. `tools/review/bin/review.js` runs TypeScript source under plain Node with no build step, so on
  a fresh checkout, with no `dist/`, its import of a package would fail.
- `check-package` ran `attw --pack`, which packs with `npm pack`. npm ignores pnpm's `publishConfig` overrides, so the
  check would read the workspace manifest instead of the one that is published.
- The owner asked for specific names over bare ones in `tools/review` (`review-cli.ts` for its `cli.ts`).
  [0050](../workspace-and-boundaries/0050-file-names-follow-primary-export.md) and
  [0107](../workspace-and-boundaries/0107-react-component-and-icon-filenames.md) list `cli.ts` as a fixed role file
  name, and [0085](../testing-and-quality/0085-coverage-counts-code-with-logic.md) leaves `**/src/cli.ts` out of
  coverage.

## Decision

1. **The language models are a published package** (amends 0088 item 2). `@jrb-capstone/ai-models`
   (`packages/ai-models`, `scope:shared`, `type:package`, `runtime:agnostic`, MIT) declares `LanguageModel` and one
   `UPPER_CASE` constant per model, under `src/vendors/<vendor>/models/<generation>/<model>.ts`: `CLAUDE_HAIKU_5_5`,
   `CLAUDE_OPUS_5_5`, `GEMINI_4_ARGON`, `GROK_4_7` and `QWEN_3_6`. A `LanguageModel` holds only what is true of the
   model wherever it runs: its `name`, whether a chat loop turns its thinking off (`disableThinking`), and, where the
   vendor's model documentation lists them, its effort levels (`efforts`). `runtime-agnostic-shared-ai-models` is
   retired.
2. **`ServedModel` replaces `ProviderModel`, and `ModelSpec` goes** (amends 0088 item 1).
   `runtime-agnostic-shared-model-contracts` declares `ServedModel { model: LanguageModel; id: string }`, a model as one
   provider serves it, and imports `LanguageModel` from the package without re-exporting it.
3. **Provider facts stay with the provider.** Each provider adapter keeps its own ids for the models it serves (for
   example Bedrock's `us.anthropic.claude-haiku-5-5`). The fake model used by end-to-end runs is a module-private
   `FAKE_MODEL` in `libs/platform/shared/ai-providers/src/ollama/ollama-provider.ts`, so no test double is published.
   `tools/infra/src/names.ts` takes `CHAT_AI_MODEL` from `CLAUDE_HAIKU_5_5.name` and keeps the provider key
   (`CHAT_AI_PROVIDER`) and Bedrock's two ids as its own constants: the provider registry is a library a tool may not
   import, and the ids are Bedrock's.
4. **Effort levels a harness defines stay with the harness.** The Claude Code CLI's effort levels belong to that CLI
   (`tools/review`), not to the Claude models, so `CLAUDE_OPUS_5_5` and `CLAUDE_HAIKU_5_5` carry no `efforts`.
5. **A package reads from source inside the workspace and publishes `dist/`** (amends 0027 and 0105). The workspace
   `package.json` exports `{ "@capstone/source": "./src/index.ts", "types": "./.out-tsc/index.d.ts", "default":
   "./src/index.ts" }`, as a library does, with no top-level `types`. `publishConfig` holds the published `exports`
   (`./dist/index.d.ts`, `./dist/index.js`) and `types`, which pnpm puts in the manifest when it packs, so the tarball
   names only `dist/` and never `@capstone/source`. `create-package` writes this shape.
6. **`check-package` checks the packed tarball.** It runs `pnpm pack` into a temporary folder and gives the tarball
   to `attw`, so the types are checked against the manifest that is published.
7. **`tools/review`'s entry module is `src/review-cli.ts`** (amends 0107, and 0050 through it). The rule is scoped
   to `tools/review`; the other tools keep `cli.ts` until a change of their own renames it.
8. **Coverage leaves out `tools/review/src/review-cli.ts`** (amends 0085), by its exact path beside `**/src/cli.ts`.
   A wildcard such as `**/src/*-cli.ts` would also leave out any later `<name>-cli.ts` that holds logic.

## Consequences

- Libraries and tools read one list of models, and a tool can import a model without a build step. A new model is a
  file in the package and a line in each `models` table that serves it.
- Nx still builds a package before its readers' checks (`^build` in `nx.json`); a run of source outside Nx no longer
  needs that build.
- The API report (`packages/ai-models/api/ai-models.api.md`) shows each change to the published models in review.
- `sonar-project.properties` reads `packages/**/tsconfig*.json`, so Sonar loads the package's TypeScript configs.

## Alternatives considered

- **Keep the models in a library and let tools import it:** breaks the rule that tools never depend on libraries.
- **A tool project for the models:** a library could not import it, so the chat service would keep its own copy.
- **Keep packages `dist`-only in the workspace:** every plain `node` run of a tool would need a package build first,
  and a fresh checkout would fail until one ran.
- **`attw --pack`:** packs with npm, which does not apply `publishConfig`, so it checks the wrong manifest.
- **Re-export `LanguageModel` from `runtime-agnostic-shared-model-contracts`:** a cross-project re-export, which
  `AGENTS.md` 0.0a forbids.
- **`**/src/*-cli.ts` in the coverage exclusions:** also matches later files that are not entry modules.
