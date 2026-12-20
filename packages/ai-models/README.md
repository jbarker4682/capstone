# @jrb-capstone/ai-models

The AI language models this repository uses, one constant per model, and the `LanguageModel` contract they share. A
`LanguageModel` holds only what is true of a model wherever it runs: no protocol, endpoint or provider id. The chat
service's provider adapters and the tools both import it
([ADR 0110](../../docs/adrs/records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md)).

- **Project type:** a publishable package (`scope:shared`, `type:package`, `runtime:agnostic`, MIT), with no runtime
  dependencies. It runs anywhere modern JavaScript does (Node.js 22 or later, current browsers).
- **Layout:** one file per model, by vendor and model generation: `src/vendors/<vendor>/models/<generation>/<model>.ts`.

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/692bf2d0-e091-4cba-9669-bde40578da91)

```mermaid
flowchart LR
  claudeApi["provider: claude-api<br/>(platform-shared-ai-providers)"] -->|"serves as claude-haiku-5-5"| haiku["CLAUDE_HAIKU_5_5<br/>(src/vendors/anthropic)"]
  bedrock["provider: bedrock"] -->|"serves as us.anthropic.claude-haiku-5-5"| haiku
  ollama["provider: ollama"] -->|"serves as qwen3.6:27b"| qwen["QWEN_3_6<br/>(src/vendors/qwen)"]
  infra["tools-infra<br/>(src/names.ts)"] -->|"CHAT_AI_MODEL"| haiku
  review["tools-review<br/>(critique and consult seats)"] -->|"Claude seat default"| opus["CLAUDE_OPUS_5_5<br/>(src/vendors/anthropic)"]
  review -->|"Gemini seat default"| gemini["GEMINI_4_ARGON<br/>(src/vendors/google)"]
  review -->|"Grok seat default"| grok["GROK_4_7<br/>(src/vendors/x-ai)"]
  haiku -->|"is a"| lm["LanguageModel<br/>(src/types.ts)"]
  qwen -->|"is a"| lm
  opus -->|"is a"| lm
  gemini -->|"is a"| lm
  grok -->|"is a"| lm
  served["ServedModel<br/>(runtime-agnostic-shared-model-contracts)"] -->|"model"| lm
```

- Each provider adapter in `platform-shared-ai-providers` imports the models it serves and pairs each with its own id
  for it, as a `ServedModel` (`runtime-agnostic-shared-model-contracts`).
- `tools-infra` (`tools/infra`, the demo's AWS stacks) takes the chat Lambda's `AI_MODEL` value from
  `CLAUDE_HAIKU_5_5.name`.
- `tools-review` (`tools/review`, the plan critique and consult checks) uses `CLAUDE_OPUS_5_5`, `GEMINI_4_ARGON` and
  `GROK_4_7` as its three seats' default models.

---

## Exports

| Export | File | Purpose |
|---|---|---|
| `LanguageModel` | `src/types.ts` | a model's `name` (also its vendor API id), `disableThinking`, and `efforts` where the vendor's model documentation lists them |
| `CLAUDE_HAIKU_5_5` | `src/vendors/anthropic/models/claude-5-5/claude-haiku-5-5.ts` | Claude Haiku 5.5, the chat service's model on the Claude API and Bedrock; thinking off |
| `CLAUDE_OPUS_5_5` | `src/vendors/anthropic/models/claude-5-5/claude-opus-5-5.ts` | Claude Opus 5.5, `tools-review`'s Claude seat default; thinking off |
| `GEMINI_4_ARGON` | `src/vendors/google/models/gemini-4/gemini-4-argon.ts` | Gemini 4 Argon, `tools-review`'s Gemini seat default, with the effort levels Google's thinking guide lists |
| `GROK_4_7` | `src/vendors/x-ai/models/grok-4/grok-4-7.ts` | Grok 4.7, `tools-review`'s Grok seat default, with the effort levels xAI's reasoning guide lists |
| `QWEN_3_6` | `src/vendors/qwen/models/qwen-3/qwen-3-6.ts` | Qwen 3.6, the local model on Ollama; thinking off |

- **Thinking off:** a chat loop turns a model's thinking off when `disableThinking` is true, because a replayed tool
  turn must carry its reasoning blocks unchanged and `ChatMessage` cannot hold them.
- **Effort levels:** a harness's own effort levels, such as the Claude Code CLI's, stay with that harness, so the
  Claude models carry no `efforts`.

```ts
import { CLAUDE_HAIKU_5_5, type LanguageModel } from '@jrb-capstone/ai-models';

const model: LanguageModel = CLAUDE_HAIKU_5_5;
console.log(model.name); // 'claude-haiku-5-5'
```

---

## Settings

None.

---

## How to run and test

```bash
pnpm nx run @jrb-capstone/ai-models:lint
pnpm nx run @jrb-capstone/ai-models:typecheck
pnpm nx run @jrb-capstone/ai-models:unit            # src/tests/index.unit.ts: every exported model
pnpm nx run @jrb-capstone/ai-models:build           # dist/: index.js and index.d.ts
pnpm nx run @jrb-capstone/ai-models:package-check   # publint, manifest, types on the packed tarball, API report
pnpm nx release --dry-run --yes                     # next version and packed files; changes nothing
```

- **`build` and `package-check`:** `package-check` checks what `build` wrote, the published manifest included. A
  changed public API rewrites `api/ai-models.api.md` locally, to review and commit with the change; on CI a
  difference fails.
- **Inside the workspace:** projects read this package from `src/`, so a tool run with plain `node` needs no build
  first; the published tarball holds only `dist/` ([packages](../README.md)).

---

## Competencies

What this project does for items of the [competency register](../../docs/competencies.md), which alone holds each
item's status and target. Diagram: "How it fits together" above.

- **Decisions:**
  [ADR 0088](../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md) (providers and
  models),
  [ADR 0110](../../docs/adrs/records/agent-chat-and-ai/0110-shared-ai-models-package-and-language-model-contract.md)
  (this package)

### Implemented

- **[One AI library: providers declare their models; Claude API on the demo](../../docs/competencies.md#one-ai-library-providers-declare-their-models-claude-api-on-the-demo):**
  - language models separate from the providers that serve them (#272), in one published package that libraries and
    tools both import (#55). Diagram: "How it fits together" above.
  - the Claude API, Bedrock and Ollama adapters serve them (#272). Diagram: "How it fits together" above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../docs/glossary.md) and
[agent chat architecture](../../docs/architecture/agent-chat.md#terms).
