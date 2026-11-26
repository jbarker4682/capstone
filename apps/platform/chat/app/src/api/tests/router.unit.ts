import { matchRoute, type PublicRoute, type Route, type RouteHandler } from '../router.ts';

const handler: RouteHandler = () => undefined;
const open: PublicRoute = { method: 'POST', path: '/session', public: true, handler: () => undefined };
const list: Route = { method: 'GET', path: '/conversations', handler };
const refresh: Route = { method: 'POST', path: '/turns/:id/refresh', handler };
const routes: (Route | PublicRoute)[] = [
  list,
  { method: 'GET', path: '/conversations/:id', handler },
  { method: 'DELETE', path: '/conversations/:id', handler },
  refresh,
  open,
];

describe('matchRoute', () => {
  it('matches a literal path', () => {
    expect(matchRoute(routes, 'GET', '/conversations')).toEqual({ kind: 'found', route: list, params: {}, path: '/conversations' });
  });

  it('gives the matched route itself, so a public one is told apart', () => {
    expect(matchRoute(routes, 'POST', '/session')).toEqual({ kind: 'found', route: open, params: {}, path: '/session' });
  });

  it('matches a pattern and decodes its parameters', () => {
    expect(matchRoute(routes, 'POST', '/turns/a%20b/refresh')).toEqual({
      kind: 'found',
      route: refresh,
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
