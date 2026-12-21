import { existsSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Found } from '../types.ts';

// The governance root (specs/015-docs-by-audience/contracts/governance-logs-layout.md, sections 1 and 2): the checkout
// of the private governance repository, where critique records and consult folders live. Spec artifacts, the
// constitution and a consult's scope files stay in capstone.

const OVERRIDE = 'CAPSTONE_GOVERNANCE_DIR';
const DEFAULT_FOLDER = '.governance';

// CAPSTONE_GOVERNANCE_DIR when it is set, else .governance/ in the capstone checkout. A relative value is read from
// the capstone root, so the agent hooks and this tool resolve it the same way from any folder. A root that is not
// there is a problem, never a quiet fallback to capstone.
export function resolveGovernanceRoot(capstoneRoot: string, io: { env: NodeJS.ProcessEnv }): Found<{ root: string; explicit: boolean }> {
  const value = io.env[OVERRIDE] ?? '';
  const explicit = value !== '';
  const root = explicit ? resolve(capstoneRoot, value) : join(capstoneRoot, DEFAULT_FOLDER);
  if (existsSync(root) && statSync(root).isDirectory()) {return { ok: true, root: realpathSync(root), explicit };}
  return {
    ok: false,
    problem: `the governance root ${root} is not a folder: clone the governance repository there, or set ${OVERRIDE} to its checkout (a linked worktree has no ${DEFAULT_FOLDER}/ of its own and must set ${OVERRIDE})`,
  };
}
