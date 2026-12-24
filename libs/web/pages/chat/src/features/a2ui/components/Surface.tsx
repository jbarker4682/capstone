import { Alert, vars } from 'design-system';
import type { ReactNode } from 'react';
import {
  bindingOf,
  childrenOf,
  CURRENCY_PATH,
  formState,
  partsOf,
  ROOT_COMPONENT_ID,
  type CatalogComponent,
  type CatalogComponentOf,
  type CatalogName,
  type Messages,
} from 'runtime-agnostic-chat-contracts';
import type { LoadHistory } from '../../history/RowHistory.tsx';
import { useFormatMessage } from '../messages.ts';
import { readSurface, valueAt, type Surface as SurfaceModel } from '../read-surface.ts';
import { CardView } from './views/CardView.tsx';
import { DataTableView } from './views/DataTableView.tsx';
import { FormView, type SendAction } from './views/FormView.tsx';

/** The keys of the surface's own text, scoped as the owner's i18n design has them (#239). */
export const surfaceMessageKeys = {
  Components: {
    Chat: {
      A2ui: {
        Surface: {
          Unshowable: 'components.chat.a2ui.surface.unshowable',
          ComponentUnshowable: 'components.chat.a2ui.surface.componentUnshowable',
        },
      },
    },
  },
};

const KEYS = surfaceMessageKeys.Components.Chat.A2ui.Surface;

/** The surface's `en-US` text. */
export const surfaceMessages: Messages = {
  [KEYS.Unshowable]: "This answer can't be shown.",
  [KEYS.ComponentUnshowable]: "This part of the answer can't be shown.",
};

export interface SurfaceProps {
  /** The answer's A2UI messages, as received; each is validated before anything renders. */
  messages: readonly unknown[];
  /** The answer's `asOf`, shown under a table, and on a card, that binds none of its own. */
  asOf: string | null;
  /** Sends a component's submit or cancel for this answer; its messages come back through `messages`. */
  onAction: SendAction;
  /** Reads a row's edit history, for a table's row details. */
  loadHistory?: LoadHistory | undefined;
}

/**
 * What the surface resolves for a view before it renders, as A2UI's renderers do ("resolves data bindings, function
 * calls, child references, and actions before passing values to your element",
 * https://a2ui.org/guides/authoring-universal-components.md): no view reads the data model itself.
 */
interface ViewProps<Name extends CatalogName> {
  readonly component: CatalogComponentOf<Name>;
  /** Each bound property's value in the data model, by property name, as the entry's parts name them. */
  readonly bound: Readonly<Record<string, unknown>>;
  /** Its children, rendered, for a component whose entry has a children part. */
  readonly children: readonly ReactNode[];
  readonly currency: string | undefined;
  readonly asOf: string | null;
  readonly onAction: SendAction;
  readonly loadHistory: LoadHistory | undefined;
}

type View<Name extends CatalogName> = (props: ViewProps<Name>) => ReactNode;

function ComponentUnshowable() {
  const format = useFormatMessage();
  return <Alert tone="error">{format({ id: KEYS.ComponentUnshowable })}</Alert>;
}

// One view per catalog entry, each a design-system-based component; the mapped type makes an entry without a view fail
// to compile. A view states only its own component's properties
const VIEWS: { readonly [Name in CatalogName]: View<Name> } = {
  Column: ({ children }) => <div style={{ display: 'flex', flexDirection: 'column', gap: vars['space.3'] }}>{children}</div>,
  DataTable: ({ component, bound, currency, asOf, loadHistory }) => (
    <DataTableView component={component} rows={bound['rows']} boundAsOf={bound['asOf']} currency={currency} asOf={asOf} loadHistory={loadHistory} />
  ),
  Card: ({ component, bound, currency, asOf }) => <CardView component={component} values={bound['values']} boundAsOf={bound['asOf']} currency={currency} asOf={asOf} />,
  // A state that fails its schema shows in the Form's place; no state is made up for it. A sent Form shows its amounts
  // in the surface's currency, as the table and the card do (#243)
  Form: ({ component, bound, onAction, currency }) => {
    const state = formState.safeParse(bound['state']);
    return state.success ? <FormView component={component} state={state.data} onAction={onAction} currency={currency} /> : <ComponentUnshowable />;
  },
};

type Rendering = Omit<ViewProps<CatalogName>, 'component' | 'bound' | 'children'> & { readonly surface: SurfaceModel };

function isComponentOf<Name extends CatalogName>(component: CatalogComponent, name: Name): component is CatalogComponentOf<Name> {
  return component.component === name;
}

// The component rendered by its entry's view, with its bindings resolved through the entry's parts
function renderAs<Name extends CatalogName>(name: Name, component: CatalogComponent, children: readonly ReactNode[], rendering: Rendering): ReactNode {
  if (!isComponentOf(component, name)) {return null;}
  const { surface, ...shared } = rendering;
  const bound = Object.fromEntries(
    partsOf(name).bindings.map((binding) => {
      const at = bindingOf(component, binding);
      return [binding, at === undefined ? undefined : valueAt(surface.data, at.path)];
    }),
  );
  const view: View<Name> = VIEWS[name];
  return view({ ...shared, component, bound, children });
}

// A component and, through its entry's children part, everything under it
function SurfaceComponent({ id, rendering }: { id: string; rendering: Rendering }) {
  const component = rendering.surface.components.get(id);
  if (component === undefined) {return null;}
  const children = childrenOf(component).map((child) => <SurfaceComponent key={child} id={child} rendering={rendering} />);
  return renderAs(component.component, component, children, rendering);
}

/** One answer, rendered through chat's catalog only; an invalid answer shows an error in its place (FR-004, FR-009). */
export function Surface({ messages, asOf, onAction, loadHistory }: SurfaceProps) {
  const format = useFormatMessage();
  const surface = readSurface(messages);
  if (surface === undefined) {return <Alert tone="error">{format({ id: KEYS.Unshowable })}</Alert>;}
  const currency = valueAt(surface.data, CURRENCY_PATH);
  return (
    <SurfaceComponent id={ROOT_COMPONENT_ID} rendering={{ surface, currency: typeof currency === 'string' ? currency : undefined, asOf, onAction, loadHistory }} />
  );
}
