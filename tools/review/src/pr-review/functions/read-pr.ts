import { isRecord } from '../../functions/is-record.ts';
import type { Io } from '../../types.ts';
import { gh } from './gh.ts';

type Pr = { readonly head: string; readonly body: string };

export async function readPr(io: Io, pr: string): Promise<Pr> {
  const output: unknown = JSON.parse(await gh(io, ['pr', 'view', pr, '--json', 'headRefOid,body']));
  if (!isRecord(output) || typeof output['headRefOid'] !== 'string' || typeof output['body'] !== 'string') {
    throw new Error(`gh pr view ${pr}: unexpected output`);
  }
  return { head: output['headRefOid'], body: output['body'] };
}
