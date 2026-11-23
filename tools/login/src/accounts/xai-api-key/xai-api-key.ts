import type { Account, LoginStatus } from '../../account.ts';
import { apiKeyFile, replyProblem } from '../../api-key-file.ts';
import { jsonObject, stringField } from '../../json-object.ts';

const API_KEY_URL = 'https://api.x.ai/v1/api-key';
// The flags GET /v1/api-key returns (docs.x.ai/developers/rest-api-reference/inference/other.md); any one set means
// the key cannot be used, though the call itself succeeds
const BLOCKING_FLAGS = ['api_key_blocked', 'api_key_disabled', 'team_blocked'] as const;

// The key critique-run and consult-run send to Grok (tools/review/src/reviewers.ts line 56). The endpoint reports
// no expiry, and its docs disagree on an invalid key's status (400 in openapi.json, 401 in debugging.md), so any
// status but 200 fails.
export const xaiApiKey: Account = {
  title: 'xAI API key (Grok reviews)',
  fix: { say: 'put a valid xAI API key in the file XAI_API_KEY_FILE names (default ~/.config/capstone/xai-api-key)' },
  recheckAfterMinutes: 60,
  async check(probe): Promise<LoginStatus> {
    const file = await apiKeyFile(probe, 'XAI_API_KEY_FILE', '.config/capstone/xai-api-key');
    if (!file.ok) return { ok: false, identity: '', expirySource: 'none', problem: file.problem };
    const reply = await probe.get(API_KEY_URL, { headers: { Authorization: `Bearer ${file.key}` }, timeoutMs: 15_000 });
    const body = jsonObject(reply.body);
    if (reply.status !== 200 || body === undefined) {
      return { ok: false, identity: file.path, expirySource: 'none', problem: replyProblem(reply.status, reply.body, file.key) };
    }
    const identity = `${stringField(body, 'name') ?? 'key'} (${stringField(body, 'redacted_api_key') ?? 'redacted'})`;
    const blocked = BLOCKING_FLAGS.filter((flag) => body[flag] === true);
    if (blocked.length > 0) return { ok: false, identity, expirySource: 'none', problem: `the key is not usable: ${blocked.join(', ')}` };
    return { ok: true, identity, expirySource: 'none' };
  },
};
