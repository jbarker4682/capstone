import { matchRoute, type Route, type RouteHandler } from '../router.ts';

const handler: RouteHandler = () => undefined;
const routes: Route[] = [
  { method: 'GET', path: '/conversations', handler },
  { method: 'GET', path: '/conversations/:id', handler },
  { method: 'DELETE', path: '/conversations/:id', handler },
  { method: 'POST', path: '/turns/:id/refresh', handler },
];

describe('matchRoute', () => {
  it('matches a literal path', () => {
    expect(matchRoute(routes, 'GET', '/conversations')).toEqual({ kind: 'found', handler, params: {}, path: '/conversations' });
  });

  it('matches a pattern and decodes its parameters', () => {
    expect(matchRoute(routes, 'POST', '/turns/a%20b/refresh')).toEqual({
      kind: 'found',
      handler,
      params: { id: 'a b' },
      path: '/turns/:id/refresh',
    });
  });

  it('chooses the route by method', () => {
    expect(matchRoute(routes, 'DELETE', '/conversations/c1')).toMatchObject({ kind: 'found', params: { id: 'c1' } });
  });

  it('reports the allowed methods when only the method is wrong', () => {
    expect(matchRoute(routes, 'PUT', '/conversations/c1')).toEqual({ kind: 'method-not-allowed', allow: ['GET', 'DELETE'] });
  });

  it.each(['/missing', '/conversations/', '/conversations/c1/extra', '/turns/t1', '/conversations/%E0%A4%A'])(
    'finds nothing for %s',
    (path) => {
      expect(matchRoute(routes, 'GET', path)).toEqual({ kind: 'not-found' });
    },
  );
});
