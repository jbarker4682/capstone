import { CONSULT_SEATS } from '../../consult/seats.ts';
import { readApiKey } from '../api-adapter.ts';
import { API_REVIEW_ADAPTERS } from '../registry.ts';
import { fakeVault, TOOLING_ENV } from '../../tests/mocks/fake-vault.mock.ts';

// The contract every registered adapter keeps.
const ADAPTERS = Object.values(API_REVIEW_ADAPTERS).map((adapter) => [adapter.name, adapter] as const);

describe('readApiKey', () => {
  it.each(ADAPTERS)("reads %s's key from the tooling project, trimmed", async (name, adapter) => {
    const vault = fakeVault({ [adapter.keyName]: `${name}-key\n` });
    await expect(readApiKey(adapter, { env: TOOLING_ENV, bws: vault.bws })).resolves.toEqual({ ok: true, key: `${name}-key` });
  });

  it.each(ADAPTERS)('says why %s could not read its key, never a value', async (_name, adapter) => {
    const vault = fakeVault({});
    await expect(readApiKey(adapter, { env: TOOLING_ENV, bws: vault.bws })).resolves.toEqual({
      ok: false,
      problem: `API key not readable: the Bitwarden project in CAPSTONE_TOOLING_BWS_PROJECT_ID has no secret ${adapter.keyName}`,
    });
    const failing = () => Promise.resolve({ code: 1, stdout: `${adapter.keyName}-value`, stderr: 'Error: unauthorized' });
    await expect(readApiKey(adapter, { env: TOOLING_ENV, bws: failing })).resolves.toEqual({
      ok: false,
      problem: 'API key not readable: bws secret list exited 1: Error: unauthorized',
    });
  });
});

describe('effort levels', () => {
  it('sends each adapter and each seat an effort its default model documents', () => {
    const sent = [
      ...ADAPTERS.flatMap(([, adapter]) => (adapter.defaultEffort === undefined ? [] : [{ name: adapter.label, effort: adapter.defaultEffort, levels: adapter.defaultModel.efforts ?? [] }])),
      ...CONSULT_SEATS.flatMap((seat) => (seat.effort === undefined ? [] : [{ name: seat.label, effort: seat.effort, levels: seat.efforts }])),
    ];
    expect(sent.map((one) => one.name)).toEqual(['Grok (xAI API)', 'Gemini (Google Interactions API)', 'Grok (xAI API)', 'Gemini (Google Interactions API)', 'Claude (claude -p, subscription)']);
    expect(sent.filter((one) => !one.levels.includes(one.effort))).toEqual([]);
  });

  it("gives each API seat its adapter's default model and that model's efforts", () => {
    const seats = CONSULT_SEATS.filter((seat) => ADAPTERS.some(([name]) => name === seat.name));
    expect(seats.map((seat) => [seat.name, seat.model, seat.efforts])).toEqual(ADAPTERS.map(([name, adapter]) => [name, adapter.defaultModel.name, adapter.defaultModel.efforts ?? []]));
  });
});
