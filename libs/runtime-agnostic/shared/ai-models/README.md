# runtime-agnostic-shared-ai-models

One folder per model, each a `ModelSpec`: the rules that hold for that model on every provider that serves it, with
no protocol, endpoint or provider id. Provider adapters import the models they serve and map each to their own id
([ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md)). A contracts library (`scope:shared`,
`type:contracts`, `runtime:agnostic`).

## How it fits together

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

The provider adapters come in #272 commit 3; until then nothing imports these modules.

## Exports

| Export | File | Purpose |
|---|---|---|
| `claudeHaiku55` | `src/claude-haiku-5-5/claude-haiku-5-5.ts` | Claude Haiku 5.5, the same model on the Claude API and Bedrock; thinking off |
| `qwen36` | `src/qwen-3-6/qwen-3-6.ts` | Qwen 3.6, the local model on Ollama; thinking off |
| `fakeModel` | `src/fake-model/fake-model.ts` | The model `tools-test-e2e`'s fake Ollama server plays from a replies file; thinking off |

Thinking is off for every model because a replayed tool turn must carry its reasoning blocks unchanged, and
`ChatMessage` cannot hold them.

## Settings

None.

## How to run and test

```bash
pnpm nx run runtime-agnostic-shared-ai-models:lint
pnpm nx run runtime-agnostic-shared-ai-models:typecheck
```

It holds declarations only, so it has no unit tests; the provider adapters' tests use the modules.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagram: "How it fits together" above; decision:
[ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md).

- Implemented:
  - Model modules separate from providers (#272 commit 2): 12-1. Diagram: "How it fits together" above. Row: "One AI
    library: provider adapters declare their models, chosen provider first" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
- Planned:
  - The Claude API, Bedrock and Ollama adapters serve them: 12-1, #272 commit 3. Diagram: "How it fits together"
    above. Row: "One AI library: provider adapters declare their models, chosen provider first" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).

## Terms

- **Model module, provider adapter:** see [docs/glossary.md](../../../../docs/glossary.md) (Workspace and workflow).
- **Adaptive thinking:** see [docs/glossary.md](../../../../docs/glossary.md) (Chat agent).
- **Contracts library:** a project that holds only shared types and declarations.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
