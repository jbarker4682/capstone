# design-system-sample-app

The Design system page: a micro-frontend the host loads at `/capstone/design-system` (the "Design system" tab). It
shows the design-system picker, then every component [`design-system`](../../../../../libs/design-system/README.md)
exports, filled with mock data, so a visitor can switch design systems and watch each part change (#325).

---

## How it fits together

[View in Mermaid Chart](https://mermaid.ai/d/d160032d-c0a2-457a-9d2a-0c7c3f508f34)

```mermaid
flowchart LR
  host(["host-app"]) -->|"mount(container, props)"| mount["mount<br/>(src/main.tsx)"]
  mount --> page["App<br/>(src/container/App/App.tsx)"]
  page --> grid["SampleGrid<br/>(src/components/SampleGrid/SampleGrid.tsx)"]
  grid --> samples["a Card per component:<br/>Button, Alert, NavList, MenuButton, ..."]
  grid -.->|"lazy, its own chunk"| form["Form<br/>(src/lazy/Form/Form.tsx)"]
  grid --> table["SampleTable<br/>(src/components/SampleTable/SampleTable.tsx)"]
  rows[("MOCK_ROWS<br/>(src/components/SampleTable/mocks/constants.ts)")] --> table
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
- The table holds 24 mock rows. The page owns their sort, filter, page and selected row, because `DataTable` only reports
  changes (ADR 0042), and passes the unfiltered count, so the pager reads "1-5 of 7 records (filtered from 24)" while
  the filter hides rows. Dates, money and counts are formatted in the reader's locale.
- A muted last line, "Mounted at {basePath} (path {path})", shows the mount props, and `host-e2e` reads it.

---

## Competencies

What this project does for items of the [competency register](../../../../../docs/competencies.md), which alone holds
each item's status and target. Diagrams: the one above, the
[design-system diagram](../../../../../libs/design-system/README.md#how-it-fits-together), and the architecture
overview in docs/competencies.md.

### Implemented

- **[Demo layout: workspace tabs, name menu, full-height chat, showcase](../../../../../docs/competencies.md#demo-layout-workspace-tabs-name-menu-full-height-chat-showcase):**
  the component showcase, on the demo too: the picker and every exported component with mock data, a table that
  sorts, filters and pages, checked with axe in `host-e2e` (`tests/open.spec.ts`; #325, #262). Diagram: the one
  above.
- **[React host with TanStack Router, failure and loading states](../../../../../docs/competencies.md#react-host-with-tanstack-router-failure-and-loading-states):**
  loaded through the host with the host's shared React, its styles removed when it unmounts (`host-e2e`'s
  `tests/shared.spec.ts` and `tests/navigation.spec.ts`). Diagram: the one above.

### Planned

Nothing open for this project.

---

## Terms

Shared repository terms are defined in the [glossary](../../../../../docs/glossary.md) and the
[design-system README](../../../../../libs/design-system/README.md#terms).
