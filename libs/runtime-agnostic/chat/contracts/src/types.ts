import type { ActionMetadata, ToolResult } from 'runtime-agnostic-shared-data-contracts';
import type { z } from 'zod';

/** What an A2UI component shows: other components, one tool result of an accepted kind, or one published action. */
export type A2UIDisplayRole =
  | { readonly kind: 'layout' }
  | { readonly kind: 'result'; readonly accepts: (result: ToolResult) => boolean; readonly needs: string }
  | { readonly kind: 'action'; readonly actionKinds: readonly ActionMetadata['kind'][] };

/** One component chat offers through A2UI: its properties, what it shows, and how the model is told about it. */
export interface A2UIMetadata {
  /**
   * What the plan prompt tells the model about it; model-facing, English.
   * @example 'A Column lays out other components.'
   */
  readonly description: string;

  /**
   * The component's A2UI properties: an object schema whose structural properties use the shared schemas of
   * `zod-schemas/a2ui.ts`, so they are found by schema identity.
   * @example z.strictObject({ id: componentId, component: z.literal('Column'), children: childList })
   */
  readonly schema: { readonly shape: z.core.$ZodShape };

  /**
   * What it shows: other components, a result, or an action.
   * @example { kind: 'layout' }
   */
  readonly shows: A2UIDisplayRole;

  /**
   * The schema of the value at its state binding, for a component with one.
   * @example formState
   */
  readonly state?: z.ZodType;
}

/** An entry's structural properties, found by the shared schemas they use (`zod-schemas/a2ui.ts`), not by their names. */
export interface A2UIBindings {
  /**
   * The property holding the action it sends, if any.
   * @example 'action'
   */
  readonly action: string | undefined;

  /**
   * Every property bound to the data model, the state binding included.
   * @example ['rows', 'totalRows', 'asOf']
   */
  readonly bindings: readonly string[];

  /**
   * The property holding its children, for a layout.
   * @example 'children'
   */
  readonly children: string | undefined;

  /**
   * The property bound to its own state, for a component with state.
   * @example 'state'
   */
  readonly state: string | undefined;
}

/** What a presentation plan's components are checked against: this turn's results and the published actions. */
export interface PlanAcceptsContext {
  /**
   * The actions the datasets publish for a user to take (`describe_datasets`), by name.
   * @example new Map([['addExpense', action]])
   */
  readonly actions: ReadonlyMap<string, ActionMetadata>;

  /**
   * Each result this turn's tool calls produced, by its `resultId`.
   * @example new Map([['r1', rowsResult]])
   */
  readonly results: ReadonlyMap<string, ToolResult>;
}
