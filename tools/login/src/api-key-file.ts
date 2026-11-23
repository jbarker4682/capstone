import type { Probe } from './account.ts';
import { firstLine } from './first-line.ts';

export type KeyFile = { readonly ok: true; readonly path: string; readonly key: string } | { readonly ok: false; readonly path: string; readonly problem: string };

/**
 * An API key read from the file a variable names, else its default under the home folder; the key is returned for
 * one request and never kept. The option passes its own variable and default (tools/review uses the same ones).
 */
export async function apiKeyFile(probe: Probe, variable: string, defaultPath: string): Promise<KeyFile> {
  const named = probe.env[variable];
  const path = named === undefined || named === '' ? `${probe.env['HOME'] ?? '~'}/${defaultPath}` : named;
  const hint = `set ${variable} (default ~/${defaultPath})`;
  try {
    const key = (await probe.readFile(path)).trim();
    return key === '' ? { ok: false, path, problem: `API key file ${path} is empty; ${hint}` } : { ok: true, path, key };
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'unreadable';
    return { ok: false, path, problem: `API key not readable: ${path} (${code}); ${hint}` };
  }
}

/** A server's reply as one line, with the key masked in case the reply echoes it */
export function replyProblem(status: number, body: string, key: string): string {
  const said = firstLine(body, '');
  return `HTTP ${status}${said === '' ? '' : `: ${said.slice(0, 300)}`}`.replaceAll(key, '<key>');
}
