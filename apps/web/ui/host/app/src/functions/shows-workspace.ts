import type { Session } from '../sign-in/sign-in.ts';

/**
 * Reports whether the workspace and its micro-frontends may be loaded for the given session state
 * (only when sign-in is disabled or the user is signed in).
 */
export function showsWorkspace(session: Session): boolean {
  return session.state === 'open' || session.state === 'signed-in';
}
