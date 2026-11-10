import { z } from 'zod';
import { dataBinding } from './a2ui.ts';

/** The expenses catalog (spec 012 contracts/a2ui-catalog.md); a URN, not a web address we pretend to own. */
export const EXPENSES_CATALOG_ID = 'urn:jrb-capstone:a2ui:catalog:expenses:v1';

export const ROOT_COMPONENT_ID = 'root';

const id = z.string().min(1);
const title = z.string().min(1);

const column = z.strictObject({ id, component: z.literal('Column'), children: z.array(id).min(1) });

const card = z.strictObject({
  id,
  component: z.literal('Card'),
  title,
  count: dataBinding,
  total: dataBinding,
  asOf: dataBinding,
});

const dataTable = z.strictObject({
  id,
  component: z.literal('DataTable'),
  title,
  columns: z
    .array(z.strictObject({ key: id, label: title, kind: z.enum(['date', 'text', 'money', 'count']) }))
    .min(1),
  rows: dataBinding,
  totalRows: dataBinding,
});

const form = z.strictObject({
  id,
  component: z.literal('Form'),
  title,
  fields: z.array(z.strictObject({ key: id, label: title, kind: z.enum(['date', 'text', 'money', 'category']) })).min(1),
  categories: dataBinding,
  action: z.strictObject({ event: z.strictObject({ name: z.literal('addExpense') }) }),
});

/** One component of the expenses catalog; anything else fails (FR-004). */
export const catalogComponent = z.discriminatedUnion('component', [column, card, dataTable, form]);
export type CatalogComponent = z.infer<typeof catalogComponent>;

/** A surface's whole component list: unique ids, exactly one `root`, every child defined. */
export const catalogComponents = z
  .array(catalogComponent)
  .min(1)
  .superRefine((components, context) => {
    const ids = new Set<string>();
    for (const item of components) {
      if (ids.has(item.id)) context.addIssue({ code: 'custom', message: `component id '${item.id}' is repeated` });
      ids.add(item.id);
    }
    const roots = components.filter((item) => item.id === ROOT_COMPONENT_ID).length;
    if (roots !== 1) context.addIssue({ code: 'custom', message: `expected one '${ROOT_COMPONENT_ID}' component, found ${roots}` });
    for (const item of components) {
      if (item.component !== 'Column') continue;
      for (const child of item.children) {
        if (!ids.has(child)) context.addIssue({ code: 'custom', message: `'${item.id}' names undefined child '${child}'` });
      }
    }
  });

/** Data each component reads, at a fixed path per component (spec 012 contracts/a2ui-catalog.md). */
export type ComponentDataField = 'rows' | 'totalRows' | 'count' | 'total' | 'asOf';

export function componentDataPath(componentId: string, field: ComponentDataField): string {
  return `/components/${componentId}/${field}`;
}

/** The category list a Form offers. */
export const CATEGORIES_PATH = '/categories';
/** The ISO 4217 code every amount in the surface is formatted with. */
export const CURRENCY_PATH = '/currency';
