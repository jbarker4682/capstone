import { isRecord } from '../../functions/is-record.ts';

export function errorText(value: unknown): string {
  if (isRecord(value) && typeof value['message'] === 'string') {return value['message'];}
  return typeof value === 'string' ? value : JSON.stringify(value);
}
