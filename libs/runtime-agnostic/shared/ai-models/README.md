# runtime-agnostic-shared-ai-models

One folder per model, each a `ModelSpec`: the rules that hold for that model on every provider that serves it, with
no protocol, endpoint or provider id. Provider adapters import the models they serve and map each to their own id
([ADR 0088](../../../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)).

- **Project type:** A contracts library (`scope:shared`, `type:contracts`, `runtime:agnostic`).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/692bf2d0-e091-4cba-9669-bde40578da91)

```mermaid
flowchart LR
  claudeApi["provider: claude-api<br/>(platform-shared-ai-providers)"] -->|"serves as claude-haiku-5-5"| haiku["src/claude-haiku-5-5<br/>claudeHaiku55"]
  bedrock["provider: bedrock"] -->|"serves as us.anthropic.claude-haiku-5-5"| haiku
  ollama["provider: ollama"] -->|"serves as qwen3.6:27b"| qwen["src/qwen-3-6<br/>qwen36"]
  ollama -->|"serves as fake-model"| fake["src/fake-model<br/>fakeModel"]
  haiku -->|"is a"| spec["ModelSpec<br/>(runtime-agnostic-shared-model-contracts)"]
  qwen -->|"is a"| spec
  fake -->|"is a"| spec
```

The provider adapters import these modules: the `claude-api`, `bedrock` and `ollama` adapters of
`platform-shared-ai-providers` (#272).

---

## Exports

| Export | File | Purpose |
|---|---|---|
| `claudeHaiku55` | `src/claude-haiku-5-5/claude-haiku-5-5.ts` | Claude Haiku 5.5, the same model on the Claude API and Bedrock; thinking off |
| `qwen36` | `src/qwen-3-6/qwen-3-6.ts` | Qwen 3.6, the local model on Ollama; thinking off |
| `fakeModel` | `src/fake-model/fake-model.ts` | The model `tools-test-e2e`'s fake Ollama server plays from a replies file; thinking off |

Thinking is off for every model because a replayed tool turn must carry its reasoning blocks unchanged, and
`ChatMessage` cannot hold them.

---

## Settings

None.

---

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-ai-models:lint
pnpm nx run runtime-agnostic-shared-ai-models:typecheck
```

It holds declarations only, so it has no unit tests; the provider adapters' tests use the modules.

---

## Competencies

What this project does for items of the [competency register](../../../../docs/competencies.md), which alone holds each
item's status and target. Diagram: "How it fits together" above.

- **Decisions:** [ADR 0088](../../../../docs/adrs/records/agent-chat-and-ai/0088-ai-library-providers-and-models.md)

### Implemented

- **[One AI library: providers declare their models; Claude API on the demo](../../../../docs/competencies.md#one-ai-library-providers-declare-their-models-claude-api-on-the-demo):**
  - model modules separate from providers (#272). Diagram: "How it fits together" above.
  - the Claude API, Bedrock and Ollama adapters serve them (#272). Diagram: "How it fits together" above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../docs/glossary.md) and
[agent chat architecture](../../../../docs/architecture/agent-chat.md#terms).
