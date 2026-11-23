import type { Account, LoginStatus } from '../../account.ts';
import { firstLine } from '../../first-line.ts';
import { jsonObject, stringField } from '../../json-object.ts';

const DEFAULT_PROFILE = 'capstone-demo';

// `aws login` keeps 15-minute credentials it refreshes for a session of 12 hours by default; no non-secret command
// reports the session's end without an IAM permission no page names, so a short TTL stands in (#288 research).
// get-caller-identity "No permissions are required" (STS API reference).
export const awsCapstoneDemo: Account = {
  title: 'AWS (aws login)',
  fix: { say: `aws login --profile <AWS_PROFILE, default ${DEFAULT_PROFILE}>`, command: ['aws', 'login'] },
  recheckAfterMinutes: 10,
  async check(probe): Promise<LoginStatus> {
    const named = probe.env['AWS_PROFILE'];
    const profile = named === undefined || named === '' ? DEFAULT_PROFILE : named;
    const result = await probe.run('aws', ['sts', 'get-caller-identity', '--profile', profile, '--output', 'json', '--no-cli-pager'], {
      timeoutMs: 20_000,
    });
    const arn = result.code === 0 ? stringField(jsonObject(result.stdout) ?? {}, 'Arn') : undefined;
    if (arn === undefined) {
      return { ok: false, identity: profile, expirySource: 'none', problem: `profile ${profile}: ${firstLine(result.stderr)}` };
    }
    return { ok: true, identity: arn, expirySource: 'none' };
  },
};
