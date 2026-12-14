import { loadRegistry } from '../functions/load-registry.ts';

const document = {
  version: 1,
  entries: [{ id: 'sample', name: 'Sample', path: '/capstone/sample', location: '/sample/1.0.0/' }],
};

const fakeFetch = (response: Response) => vi.fn(async (_url: string | URL | Request) => response);

describe('loadRegistry', () => {
  it('returns the validated registry with overrides applied', async () => {
    const fetchFn = fakeFetch(Response.json(document));

    const { registry, applied } = await loadRegistry('/registry.json', { sample: '/sample/2.0.0/' }, fetchFn);

    expect(fetchFn).toHaveBeenCalledWith('/registry.json');
    expect(registry.entries[0]?.location).toBe('/sample/2.0.0/');
    expect(applied).toEqual(['sample']);
  });

  it('rejects when the registry cannot be fetched', async () => {
    const fetchFn = fakeFetch(new Response('', { status: 404 }));

    await expect(loadRegistry('/registry.json', {}, fetchFn)).rejects.toThrow('registry: could not load /registry.json (HTTP 404)');
  });

  it('rejects an invalid registry', async () => {
    const fetchFn = fakeFetch(Response.json({ version: 2, entries: [] }));

    await expect(loadRegistry('/registry.json', {}, fetchFn)).rejects.toThrow(/^registry: /);
  });
});
