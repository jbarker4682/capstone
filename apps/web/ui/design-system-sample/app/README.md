# design-system-sample-app

The Design system page: a micro-frontend the host loads at `/capstone/design-system` (the "Design system" tab). It
shows the design-system picker, then every component [`design-system`](../../../../../libs/design-system/README.md)
exports, filled with mock data, so a visitor can switch design systems and watch each part change (#325).

## How it fits together

```mermaid
flowchart LR
  host(["host-app"]) -->|"mount(container, props)"| mount["mount<br/>(src/main.tsx)"]
  mount --> page["App: h1, DesignSystemPicker,<br/>SampleGrid, the mount line"]
  page --> grid["SampleGrid<br/>(src/samples/sample-grid.tsx)"]
  grid --> samples["a Card per component:<br/>Button, Alert, NavList, MenuButton, ..."]
  grid -.->|"lazy, its own chunk"| form["Form<br/>(src/lazy/Form.tsx)"]
  grid --> table["SampleTable<br/>(src/samples/sample-table.tsx)"]
  rows[("mockRows<br/>(src/samples/mock-rows.ts)")] --> table
  page -->|"DesignSystemPicker sets data-ds-system"| html(["html: every page's design system"])
  host -->|"unmount(container)"| unmount["unmount<br/>(src/main.tsx)"]
```

- The page renders inside `DesignSystemRoot` and `Page`, and owns its h1 ("Design system"), as every page does
  ([micro-frontend contract](../../../../../docs/architecture/micro-frontends.md)).
- The samples sit in a grid of two columns, or one on a narrow screen, with no media query: a column is at least
  22rem and at least half the row. Each sample is a `Card` with an h2 title, so headings step down one level from the
  h1.
- The form sample loads lazily in its own chunk on first render. `host-e2e` checks that this chunk takes the host's
  shared React (`tests/shared.spec.ts`). Its space is reserved, so the samples under it do not move when it arrives.
- The text area sample shows a bordered `TextArea` that grows with its text up to four lines, then scrolls, and a bare
  one in a raised box, as the chat's question box draws it, that sends its form on Enter (Shift+Enter adds a line).
- The table holds 24 mock rows. The page owns their sort, filter, page and selected row, because `Table` only reports
  changes (ADR 0042), and passes the unfiltered count, so the pager reads "1-5 of 7 records (filtered from 24)" while
  the filter hides rows. Dates, money and counts are formatted in the reader's locale.
- A muted last line, "Mounted at {basePath} (path {path})", shows the mount props, and `host-e2e` reads it.

## Competencies

Rows in [docs/competencies.md](../../../../../docs/competencies.md) (section 2, Frontend); diagrams: the one above,
the [design-system diagram](../../../../../libs/design-system/README.md#how-it-fits-together), and the architecture
overview in docs/competencies.md.

- Implemented:
  - The component showcase: the picker and every exported component with mock data, a table that sorts, filters and
    pages, checked with axe in `host-e2e` (`tests/open.spec.ts`): 12-1, #325, on the Batch 0 branch (#262).
    Diagram: the one above. Row: "Demo layout: workspace tabs, name menu, collapsible chat history, one chat column, a
    component showcase per design system" in [2. Frontend](../../../../../docs/competencies.md#2-frontend).
  - Loaded through the host with the host's shared React, its styles removed when it unmounts (`host-e2e`'s
    `tests/shared.spec.ts` and `tests/navigation.spec.ts`): Built. Diagram: the one above. Row: "React host with TanStack Router, failure and loading states" in
    [2. Frontend](../../../../../docs/competencies.md#2-frontend).
- Planned:
  - The showcase live on the demo: 12-1, after the Batch 0 merge deploys (#262). Row: the demo layout row in
    [2. Frontend](../../../../../docs/competencies.md#2-frontend).

## Terms

- **Micro-frontend, host, registry, mock data, menu button, collapsible panel, landmark:** see
  [docs/glossary.md](../../../../../docs/glossary.md).
- **Raised surface, bare field, pager:** see [docs/glossary.md](../../../../../docs/glossary.md).
- **Design-system option, design-system picker, `data-ds-system`:** see the
  [design-system README](../../../../../libs/design-system/README.md) and the glossary.
- **Chunk:** one JavaScript file the bundler splits out, which the browser downloads only when the code needs it.
- **Mount props:** what the host passes to `mount`, among them the base path the app is mounted at and the current
  path.
- **axe:** the accessibility checker the browser tests run, against WCAG 2.2 AA (see the glossary).
- **E2e (end-to-end) test:** a test that drives the built apps from outside, as a user does.
