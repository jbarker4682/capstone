import { z } from 'zod';

/** The version this app sends (spec 011 research R1). */
export const A2UI_VERSION = 'v0.9.1';

// The published v0.9.1 schema accepts both values, and its own examples use v0.9
const version = z.enum(['v0.9', A2UI_VERSION]);

/** A JSON Pointer (RFC 6901) into a surface's data model; `~` only as `~0` or `~1`. */
export const jsonPointer = z.string().regex(/^(?:\/(?:[^~/]|~[01])*)+$/, 'must be a JSON Pointer starting with /');

/** A property bound to a data model value. */
export const dataBinding = z.strictObject({ path: jsonPointer });
export type DataBinding = z.infer<typeof dataBinding>;

// The structural properties of a catalog component. A catalog entry uses these very schemas, so code finds a
// component's bindings, children, state and action by schema identity, never by property or component name, as A2UI's
// validators find structural links "by looking for these specific schema references" (v0.9.1 a2ui_protocol.md)

/** A component's id, which children and actions name. */
export const componentId = z.string().min(1);

/** A binding to the component's own state: a value the user changes and the server records, such as a Form's. */
export const stateBinding = z.strictObject({ path: jsonPointer });

/** A layout component's children, by component id, in order. */
export const childList = z.array(componentId).min(1);

/** The A2UI action a component sends: an event naming the action. */
export const componentAction = z.strictObject({ event: z.strictObject({ name: componentId }) });
export type ComponentAction = z.infer<typeof componentAction>;

// Message level only: which properties a component may have is the catalog's business (catalog.ts)
const component = z.looseObject({ id: z.string().min(1), component: z.string().min(1) });

const surfaceId = z.string().min(1);

const createSurface = z.strictObject({
  version,
  createSurface: z.strictObject({
    surfaceId,
    catalogId: z.string().min(1),
    theme: z.unknown().optional(),
    sendDataModel: z.boolean().optional(),
  }),
});

const updateComponents = z.strictObject({
  version,
  updateComponents: z.strictObject({ surfaceId, components: z.array(component).min(1) }),
});

const updateDataModel = z.strictObject({
  version,
  updateDataModel: z.strictObject({ surfaceId, path: jsonPointer.optional(), value: z.unknown().optional() }),
});

const deleteSurface = z.strictObject({ version, deleteSurface: z.strictObject({ surfaceId }) });

/** One server → client message; strict objects make each carry exactly one message key. */
export const a2uiServerMessage = z.union([createSurface, updateComponents, updateDataModel, deleteSurface]);
export type A2uiServerMessage = z.infer<typeof a2uiServerMessage>;

/** A user action reported by the client (the `action` of a client → server message). */
export const a2uiAction = z.strictObject({
  name: z.string().min(1),
  surfaceId,
  sourceComponentId: z.string().min(1),
  timestamp: z.iso.datetime({ offset: true }),
  context: z.record(z.string(), z.unknown()),
});
export type A2uiAction = z.infer<typeof a2uiAction>;

/** The published client → server envelope for an action. */
export const a2uiClientMessage = z.strictObject({ version, action: a2uiAction });
export type A2uiClientMessage = z.infer<typeof a2uiClientMessage>;

/**
 * A Form's action as `POST /actions` takes it (spec 012 contracts/http-api.md): the A2UI action, which names the
 * action and carries the values in `context`, and whether the user sent or cancelled the Form. `a2uiAction` stays as
 * A2UI publishes it, so the published envelope still parses; only this app's own request adds `kind`.
 */
export const formAction = a2uiAction.extend({ kind: z.enum(['submit', 'cancel']) });
export type FormAction = z.infer<typeof formAction>;
