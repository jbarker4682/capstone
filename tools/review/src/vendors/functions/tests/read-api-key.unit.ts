import { readApiKey } from '../read-api-key.ts';
import { fakeVault, TOOLING_ENV } from '../../../tests/mocks/fake-vault.mock.ts';
import { ADAPTERS } from '../../../tests/mocks/adapters.mock.ts';

// The contract every registered adapter keeps.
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
