import { randomUUID } from 'node:crypto';
import { createContext, Script } from 'node:vm';
import { COGNITO_PROBE_HANDLER } from '../cognito-probe-handler.ts';

interface Target {
  readonly method: string;
  readonly url: string;
}

interface Calls {
  readonly fetched: { url: string; method: unknown; signal: unknown }[];
}

const errorWithCode = (message: string, code: string): Error => Object.assign(new Error(message), { code });

// The probe's inline code, run as Lambda runs it, with stub DNS and fetch: a host in `addresses` resolves, any other
// fails as an unknown name; a URL in `statuses` answers with that status, any other fails with a connection timeout,
// as Node's fetch does (a TypeError whose cause carries the code)
function loadProbe(targets: readonly Target[], addresses: ReadonlyMap<string, string[]>, statuses: ReadonlyMap<string, number>) {
  const calls: Calls = { fetched: [] };
  const lookup = (host: string): Promise<{ address: string; family: number }[]> => {
    const found = addresses.get(host);
    if (found === undefined) {return Promise.reject(errorWithCode(`getaddrinfo ENOTFOUND ${host}`, 'ENOTFOUND'));}
    return Promise.resolve(found.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
  };
  const fetchStub = (url: string, init: { method?: unknown; signal?: unknown }): Promise<{ status: number }> => {
    calls.fetched.push({ url, method: init.method, signal: init.signal });
    const status = statuses.get(url);
    if (status === undefined) {return Promise.reject(new TypeError('fetch failed', { cause: errorWithCode('connect ETIMEDOUT', 'ETIMEDOUT') }));}
    return Promise.resolve({ status });
  };
  const requireStub = (name: string): unknown => {
    if (name === 'node:dns') {return { promises: { lookup } };}
    throw new Error(`the probe asked for ${name}`);
  };
  const moduleExports: Record<string, unknown> = {};
  const context = createContext({
    exports: moduleExports,
    require: requireStub,
    process: { env: { PROBE_TARGETS: JSON.stringify(targets) } },
    fetch: fetchStub,
    AbortSignal,
    URL,
  });
  new Script(COGNITO_PROBE_HANDLER).runInContext(context);
  const handler = moduleExports['handler'];
  if (typeof handler !== 'function') {throw new Error('the probe exports no handler');}
  const invoke = async (): Promise<unknown> => {
    const result: unknown = await Reflect.apply(handler, undefined, []);
    return result;
  };
  return { invoke, calls };
}

const hostName = (): string => `host-${randomUUID()}.example`;

describe('Cognito probe', () => {
  it('reports the addresses and the status of a target that answers, and asks with its method and a timeout', async () => {
    const host = hostName();
    const target = { method: 'POST', url: `https://${host}/${randomUUID()}` };
    const found = ['192.0.2.10', '2001:db8::10'];
    const { invoke, calls } = loadProbe([target], new Map([[host, found]]), new Map([[target.url, 400]]));
    await expect(invoke()).resolves.toEqual([{ ...target, addresses: found, status: 400, ms: expect.any(Number) }]);
    expect(calls.fetched).toEqual([{ url: target.url, method: target.method, signal: expect.any(AbortSignal) }]);
  });

  it('reports the error code of a request that fails, after its addresses', async () => {
    const host = hostName();
    const target = { method: 'GET', url: `https://${host}/` };
    const found = ['2001:db8::20'];
    const { invoke } = loadProbe([target], new Map([[host, found]]), new Map());
    await expect(invoke()).resolves.toEqual([{ ...target, addresses: found, error: 'ETIMEDOUT', ms: expect.any(Number) }]);
  });

  it("reports a lookup's error code and sends no request", async () => {
    const target = { method: 'GET', url: `https://${hostName()}/` };
    const { invoke, calls } = loadProbe([target], new Map(), new Map([[target.url, 200]]));
    await expect(invoke()).resolves.toEqual([{ ...target, addresses: [], error: 'ENOTFOUND', ms: expect.any(Number) }]);
    expect(calls.fetched).toEqual([]);
  });

  it('resolves with one line per target, in order, whatever each one did', async () => {
    const answers = hostName();
    const times = hostName();
    const targets = [
      { method: 'POST', url: `https://${answers}/a` },
      { method: 'GET', url: `https://${times}/b` },
      { method: 'GET', url: `https://${hostName()}/c` },
    ];
    const addresses = new Map([
      [answers, ['192.0.2.1']],
      [times, ['192.0.2.2']],
    ]);
    const { invoke } = loadProbe(targets, addresses, new Map([[targets[0]?.url ?? '', 200]]));
    const lines: unknown = await invoke();
    const urls = Array.isArray(lines) ? lines.map((line: unknown) => (typeof line === 'object' && line !== null && 'url' in line ? line.url : undefined)) : [];
    expect(urls).toEqual(targets.map((target) => target.url));
  });
});
