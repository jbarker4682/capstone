import { catalogComponent, catalogComponents, componentDataPath, type CatalogComponent } from '../index.ts';

const answer: CatalogComponent[] = [
  { id: 'root', component: 'Column', children: ['card-1', 'table-1', 'form-1'] },
  {
    id: 'card-1',
    component: 'Card',
    title: 'This month',
    count: { path: componentDataPath('card-1', 'count') },
    total: { path: componentDataPath('card-1', 'total') },
    asOf: { path: componentDataPath('card-1', 'asOf') },
  },
  {
    id: 'table-1',
    component: 'DataTable',
    title: 'Expenses',
    columns: [
      { key: 'spentOn', label: 'Date', kind: 'date' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
    rows: { path: componentDataPath('table-1', 'rows') },
    totalRows: { path: componentDataPath('table-1', 'totalRows') },
  },
  {
    id: 'form-1',
    component: 'Form',
    title: 'Add an expense',
    fields: [{ key: 'category', label: 'Category', kind: 'category' }],
    categories: { path: '/categories' },
    action: { event: { name: 'addExpense' } },
  },
];

const issues = (components: unknown): string[] =>
  catalogComponents.safeParse(components).error?.issues.map((issue) => issue.message) ?? [];

describe('expenses catalog', () => {
  it('accepts an answer built from every component', () => {
    expect(catalogComponents.parse(answer)).toEqual(answer);
  });

  it('puts each component data at a fixed path', () => {
    expect(componentDataPath('table-2', 'rows')).toBe('/components/table-2/rows');
  });

  it.each([
    ['an unknown component type', { id: 'x', component: 'Chart', title: 'x' }],
    ['an unknown property', { id: 'root', component: 'Column', children: ['a'], style: 'bold' }],
    ['a Form action other than addExpense', { ...answer[3], action: { event: { name: 'deleteExpense' } } }],
    ['an unknown column kind', { ...answer[2], columns: [{ key: 'a', label: 'A', kind: 'percent' }] }],
    ['a binding that is not a pointer', { ...answer[1], count: { path: 'count' } }],
  ])('rejects %s', (_label, component) => {
    expect(catalogComponent.safeParse(component).success).toBe(false);
  });

  it('requires exactly one root', () => {
    expect(issues(answer.slice(1))).toContain("expected one 'root' component, found 0");
    expect(issues([...answer, { id: 'root', component: 'Column', children: ['card-1'] }])).toContain(
      "component id 'root' is repeated",
    );
  });

  it('requires every child to be defined and every id to be unique', () => {
    expect(issues(answer.filter((item) => item.id !== 'form-1'))).toContain("'root' names undefined child 'form-1'");
    expect(issues([...answer, answer[1]])).toContain("component id 'card-1' is repeated");
  });
});
