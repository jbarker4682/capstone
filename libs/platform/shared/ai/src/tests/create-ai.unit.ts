import { randomUUID } from 'node:crypto';
import type { ModelClient, ProviderAdapter, ProviderClientContext, ProviderModel } from 'runtime-agnostic-shared-model-contracts';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import { AI_MODEL, AI_PROVIDER, createAi, selectAi } from '../create-ai.ts';

// Generated providers and models: the library works for any registry that fits the interface (ADR 0074, 0088)
const word = (): string => `w-${randomUUID()}`;

interface Generated {
  provider: ProviderAdapter;
  made: ProviderClientContext[];
  client: ModelClient;
}

function generatedProvider(modelKeys: string[], settingErrors: string[] = []): Generated {
  const made: ProviderClientContext[] = [];
  const client: ModelClient = { chat: () => Promise.resolve({ content: '', toolCalls: [] }) };
  const models: Record<string, ProviderModel> = Object.fromEntries(
    modelKeys.map((key) => [key, { spec: { name: word(), disableThinking: true }, id: word() }]),
  );
  const provider: ProviderAdapter = {
    models,
    configure: () =>
      settingErrors.length > 0
        ? { errors: settingErrors }
        : {
            createClient(context) {
              made.push(context);
              return client;
            },
          },
  };
  return { provider, made, client };
}

const secrets: SecretSource = { get: (name) => Promise.reject(new Error(`no secret ${name} in this test`)) };

describe('selectAi and createAi', () => {
  it("make the chosen provider's client for the chosen model, with the timeout and secret source handed in", () => {
    const [providerKey, otherKey, modelKey] = [word(), word(), word()];
    const chosen = generatedProvider([word(), modelKey]);
    const other = generatedProvider([modelKey]);
    const timeoutMs = 1 + Math.floor(Math.random() * 10_000);
    const selected = selectAi({ [AI_PROVIDER]: providerKey, [AI_MODEL]: modelKey }, { [otherKey]: other.provider, [providerKey]: chosen.provider });
    if ('errors' in selected) {throw new Error(selected.errors.join('; '));}
    const model = chosen.provider.models[modelKey];
    expect(chosen.made).toEqual([]);
    expect(createAi(selected.choice, { secrets, timeoutMs })).toEqual({ client: chosen.client, provider: providerKey, model: model?.id });
    expect(chosen.made).toEqual([{ model, timeoutMs, secrets }]);
    expect(other.made).toEqual([]);
  });
});

describe('selectAi', () => {
  it('refuses an unknown provider, listing the registered ones', () => {
    const keys = [word(), word()];
    const raw = word();
    const providers = Object.fromEntries(keys.map((key) => [key, generatedProvider([word()]).provider]));
    expect(selectAi({ [AI_PROVIDER]: raw }, providers)).toEqual({
      errors: [`${AI_PROVIDER} must be one of the providers: ${keys.join(', ')}, got "${raw}"`],
    });
  });

  it("refuses a model the provider does not list, with the provider's settings errors, all at once", () => {
    const providerKey = word();
    const modelKeys = [word(), word()];
    const settingErrors = [word(), word()];
    const raw = word();
    const { provider } = generatedProvider(modelKeys, settingErrors);
    expect(selectAi({ [AI_PROVIDER]: providerKey, [AI_MODEL]: raw }, { [providerKey]: provider })).toEqual({
      errors: [`${AI_MODEL} must be one of the models ${providerKey} serves: ${modelKeys.join(', ')}, got "${raw}"`, ...settingErrors],
    });
  });

  it('requires both settings', () => {
    const providerKey = word();
    const providers = { [providerKey]: generatedProvider([word()]).provider };
    expect(selectAi({}, providers)).toEqual({ errors: [expect.stringContaining(`${AI_PROVIDER} is required`)] });
    expect(selectAi({ [AI_PROVIDER]: providerKey }, providers)).toEqual({ errors: [expect.stringContaining(`${AI_MODEL} is required`)] });
  });
});
