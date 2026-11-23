import type { Account, LoginStatus } from '../../account.ts';
import { apiKeyFile, replyProblem } from '../../api-key-file.ts';
import { jsonObject, objectField, stringField } from '../../json-object.ts';

const MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1';

// The key critique-run and consult-run send to Gemini (tools/review/src/reviewers.ts line 75). models.list spends no
// tokens, and it proves only that the key exists: "Read-only metadata endpoints such as `models.list` … only validate
// that your API key exists and don't check project tier eligibility or billing status"
// (aistudio.google.com/docs/troubleshooting.md). An invalid key gets 400 API_KEY_INVALID.
export const geminiApiKey: Account = {
  title: 'Gemini API key (Gemini reviews)',
  fix: { say: 'put a valid Gemini API key in the file GEMINI_API_KEY_FILE names (default ~/.config/capstone/gemini-api-key)' },
  recheckAfterMinutes: 60,
  async check(probe): Promise<LoginStatus> {
    const file = await apiKeyFile(probe, 'GEMINI_API_KEY_FILE', '.config/capstone/gemini-api-key');
    if (!file.ok) return { ok: false, identity: '', expirySource: 'none', problem: file.problem };
    const reply = await probe.get(MODELS_URL, { headers: { 'x-goog-api-key': file.key }, timeoutMs: 15_000 });
    if (reply.status === 200) return { ok: true, identity: `key file ${file.path}`, expirySource: 'none' };
    const error = objectField(jsonObject(reply.body) ?? {}, 'error');
    const message = error === undefined ? undefined : stringField(error, 'message');
    const problem = message === undefined ? replyProblem(reply.status, reply.body, file.key) : replyProblem(reply.status, message, file.key);
    return { ok: false, identity: file.path, expirySource: 'none', problem };
  },
};
