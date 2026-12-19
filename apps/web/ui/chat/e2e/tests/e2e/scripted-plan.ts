import { readFileSync } from 'node:fs';

// The plans the fake model answers with (fixtures/model-replies.json): a test reads titles, actions and component ids
// from them rather than restating them

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The value at `path` in parsed JSON, or undefined; read only as far as a test needs. */
export function at(value: unknown, ...path: readonly (string | number)[]): unknown {
  let node = value;
  for (const key of path) {
    if (typeof key === 'number' && Array.isArray(node)) {node = node[key];}
    else if (typeof key === 'string' && isRecord(node)) {node = node[key];}
    else {return undefined;}
  }
  return node;
}

const REPLIES: unknown = JSON.parse(readFileSync(new URL('../../fixtures/model-replies.json', import.meta.url), 'utf8'));

export interface ScriptedComponent {
  /** Its id on the surface: its place in the plan, `c1` first (contracts/a2ui-catalog.md "Client → server action"). */
  readonly id: string;
  readonly component: string;
  readonly title: string;
  readonly action: string | undefined;
}

export interface ScriptedPlan {
  /** The plan's title, which also titles a conversation it starts. */
  readonly title: string;
  readonly components: readonly ScriptedComponent[];
}

/** The plan the fake model answers `prompt` with: the last reply in its list. */
export function scriptedPlan(prompt: string): ScriptedPlan {
  const replies = at(REPLIES, 'replies', prompt);
  const last: unknown = Array.isArray(replies) ? replies.at(-1) : undefined;
  const plan: unknown = typeof last === 'string' ? JSON.parse(last) : undefined;
  const title = at(plan, 'title');
  const components = at(plan, 'components');
  if (typeof title !== 'string' || !Array.isArray(components)) {throw new Error(`fixtures/model-replies.json has no plan for "${prompt}"`);}
  return {
    title,
    components: components.map((component: unknown, index) => {
      const action = at(component, 'action');
      return { id: `c${index + 1}`, component: String(at(component, 'component')), title: String(at(component, 'title')), action: typeof action === 'string' ? action : undefined };
    }),
  };
}

/** The plan's one component of this catalog name. */
export function componentOf(plan: ScriptedPlan, name: string): ScriptedComponent {
  const found = plan.components.find((component) => component.component === name);
  if (found === undefined) {throw new Error(`the plan "${plan.title}" has no ${name}`);}
  return found;
}
