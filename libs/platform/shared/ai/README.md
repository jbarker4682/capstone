# platform-shared-ai

The AI library ([ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md)): the plumbing that picks a
model provider by `AI_PROVIDER`, then one of the models that provider lists by `AI_MODEL`, and builds that provider's
`ModelClient`. It names no provider or model: the process that starts it hands in the provider registry
(`platform-shared-ai-providers`) and a secret source (`platform-shared-secrets`). It is an application library
(`scope:shared`, `type:application`, `runtime:node`), so it depends only on contracts and the settings reader.

## How it fits together

```mermaid
flowchart LR
  env(["settings: AI_PROVIDER, AI_MODEL,<br/>the provider's own settings"]) --> select["selectAi(env, providers)<br/>(create-ai.ts)"]
  registry["providers registry<br/>(platform-shared-ai-providers)"] --> select
  select -->|"every settings error at once"| errors(["errors, joined with the process's own"])
  select -->|"AiChoice: provider, model, setup"| create["createAi(choice, { secrets, timeoutMs })<br/>(create-ai.ts)"]
  secrets["secret source<br/>(platform-shared-secrets)"] --> create
  create --> ai(["Ai: client, provider, model id"])
  ai --> chat["platform-chat-app: runTurn calls client.chat"]
```

- `selectAi` needs nothing at run time, so `platform-chat-app` reports its errors together with its own settings'
  and the secret source's errors, all at once at start (spec 009 FR-012a).
- `createAi` hands the secret source and the timeout to the chosen adapter's `createClient`. A provider that needs a
  key reads it through the secret source on each request, so a rotated key is used without a restart.
- Each model call's one `gen_ai` span is made inside the provider adapter, which reads its provider's reply (token
  usage, finish reason); this library adds none (ADR 0088 item 4).

## Exports

| Export | Purpose |
|---|---|
| `selectAi(env, providers)` | checks `AI_PROVIDER` against the registry's keys, then `AI_MODEL` against that provider's `models` and the provider's own settings; returns `{ choice }` or `{ errors }`, an unknown key listing the allowed ones |
| `createAi(choice, { secrets, timeoutMs })` | the chosen provider's client for the chosen model, as `Ai` |
| `Ai` | `client` (a `ModelClient`), `provider` (the `AI_PROVIDER` key) and `model` (the provider's own id), which each agent step records |
| `AiChoice` | the checked choice `createAi` takes |
| `AI_PROVIDER`, `AI_MODEL` | the two settings' names |

```ts
import { createAi, selectAi } from 'platform-shared-ai';
import { providers } from 'platform-shared-ai-providers';
import { readSecretSource } from 'platform-shared-secrets';

const selected = selectAi(process.env, providers);
const secrets = readSecretSource(process.env);
if ('choice' in selected && 'source' in secrets) {
  const ai = createAi(selected.choice, { secrets: secrets.source, timeoutMs: 120_000 });
  const { content } = await ai.client.chat({ messages: [{ role: 'user', content: 'Hello' }] });
}
```

## Settings

| Setting | Default | Valid values |
|---|---|---|
| `AI_PROVIDER` | required | a key of the provider registry, e.g. `ollama`, `bedrock`, `claude-api` |
| `AI_MODEL` | required | a model key that provider lists, e.g. `claude-haiku-5-5`, `qwen3.6:27b`, `fake-model` |

Each provider reads its own settings as well; they are listed in
[platform-shared-ai-providers](../ai-providers/README.md).

## Tests

```bash
pnpm nx run platform-shared-ai:lint
pnpm nx run platform-shared-ai:typecheck
pnpm nx run platform-shared-ai:typecheck-unit
pnpm nx run platform-shared-ai:unit
```

`src/tests/create-ai.unit.ts` runs on generated providers and models (random keys and ids), so it shows the library
works for any registry that fits `ProviderAdapter`: the chosen client and context, an unknown provider, a model the
provider does not list together with the provider's own settings errors, and both settings required.

## Competencies

Rows in [docs/competencies.md](../../../../docs/competencies.md). Diagram: "How it fits together" above; decision:
[ADR 0088](../../../../docs/adr/0088-ai-library-providers-and-models.md).

- Implemented:
  - Provider-then-model selection with every settings error at once, and the client built with the injected secret
    source (#272 commit 3): 12-1. Diagram: "How it fits together" above. Row: "One AI library: provider adapters
    declare their models, chosen provider first; the Claude API as the demo's provider" in
    [11. AI systems](../../../../docs/competencies.md#11-ai-systems).
- Planned:
  - The chat Lambda on the Claude API, its key in AWS Secrets Manager: 12-1, #272 commit 6. Diagram: "How it fits
    together" above. Row: "One AI library: provider adapters declare their models, chosen provider first; the Claude
    API as the demo's provider" in [11. AI systems](../../../../docs/competencies.md#11-ai-systems).

## Terms

- **AI library, provider adapter, model module, secret source, composition module, option registry, selection key:**
  see [docs/glossary.md](../../../../docs/glossary.md) (Workspace and workflow).
- **`ModelClient`, span, `gen_ai` attributes:** see [docs/glossary.md](../../../../docs/glossary.md).
- **Provider:** the outside service a model is reached through (Ollama, Amazon Bedrock, the Claude API).
- **Application library:** a project with the rules of a layer and no outside service of its own; it takes its
  adapters handed in.
- **ADR (architecture decision record):** see [docs/glossary.md](../../../../docs/glossary.md).
