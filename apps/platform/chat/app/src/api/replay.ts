import type { TurnSource } from 'platform-shared-chat-data';
import { presentationPlan, type A2uiServerMessage, type PresentationPlan } from 'runtime-agnostic-chat-contracts';
import type { ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { buildSurface, type SurfaceOptions } from '../a2ui/build-surface.ts';
import type { DataTools } from '../agent/data-tools.ts';
import { latestIso } from './latest-iso.ts';

export type AnsweredPlan = Extract<PresentationPlan, { outcome: 'answered' }>;

// The surface update has a 1 s goal (plan.md); a replay that stops answering must not hold the request open
export const REPLAY_TIMEOUT_MS = 10_000;

/** A stored plan when it is a valid answered one; undefined otherwise. */
export function answeredPlan(stored: unknown): AnsweredPlan | undefined {
  const plan = presentationPlan.safeParse(stored);
  return plan.success && plan.data.outcome === 'answered' ? plan.data : undefined;
}

/** The turn's stored plan when it is a valid answered one; undefined otherwise, so the caller answers 404. */
export function answeredPlanOf(source: TurnSource | undefined): AnsweredPlan | undefined {
  return answeredPlan(source?.presentationPlan);
}

export interface Replayed {
  /** The whole surface, rebuilt from the fresh results. */
  readonly messages: A2uiServerMessage[];
  /** The newest fresh result's `asOf`; null when the plan names no result. */
  readonly asOf: string | null;
}

/**
 * The turn's reads again (a user action, a Refresh): each stored call the plan shows, with the same tool and
 * arguments, its fresh result under the id the plan names, then the surface rebuilt from them. No model call.
 * Undefined when a read gives no result or the surface can't be built.
 */
export async function replay(tools: DataTools, plan: AnsweredPlan, source: TurnSource, surfaceId: string, surface: SurfaceOptions): Promise<Replayed | undefined> {
  const named = new Set(plan.components.flatMap((component) => (component.resultId === undefined ? [] : [component.resultId])));
  const signal = AbortSignal.timeout(REPLAY_TIMEOUT_MS);
  const results = new Map<string, ToolResult>();
  for (const call of source.toolCalls) {
    if (!named.has(call.resultId)) {continue;}
    const outcome = await tools.call(call.toolName, call.arguments, signal);
    if (outcome.outcome !== 'ok' || outcome.result === undefined) {return undefined;}
    results.set(call.resultId, outcome.result);
  }
  const built = buildSurface(surfaceId, plan, results, surface);
  if (!built.ok) {return undefined;}
  return { messages: built.messages, asOf: latestIso([...results.values()].map((result) => result.asOf)) };
}
