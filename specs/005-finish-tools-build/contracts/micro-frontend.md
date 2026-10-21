# Contract: Micro-frontend bundle (FR-006, FR-007, FR-014)

> **Superseded for web apps** by [spec 007's micro-frontend contract](../../007-shell-registry/contracts/micro-frontend.md):
> web builds are now Module Federation remotes loaded through `@module-federation/runtime`, not by
> importing `main.js`. The obligations below still apply.

Shape of a `web` build's output and how a shell uses it. Runtime helpers or types for this
contract belong in a runtime library (shell spec), not in `tools-build`.

## Files

`dist/{projectRoot}/main.js` (entry) + `dist/{projectRoot}/chunks/*.js`. JavaScript only. Deploy
the folder as-is; the shell only needs the entry URL.

## Entry module

```ts
export function mount(container: Element, props?: Record<string, unknown>): void;
export function unmount(container: Element): void;
```

Other short-named exports may exist; they are internal (shared with chunks) and not part of the
contract.

## Shell rules

1. Load with `await import('<base>/main.js')` — a plain URL, **no query string or hash** (chunks
   import `../main.js`; a different URL would create a second instance).
2. Call `mount(container, props)` with an element the shell owns; call `unmount(container)` before
   removing or reusing it.
3. Serve `main.js` and `chunks/` from the same base path; any base path works.

## Micro-frontend obligations

| Rule | Check |
|---|---|
| Render only inside `container` | shell test |
| Lazy groups load on first use, not at mount | chunk not requested before the triggering action |
| Styles are added in code at runtime (from design tokens), on render — not at module evaluation | remount restores styles |
| `unmount` leaves the container empty and removes every style it added (entry and chunks) | 0 leftover `<style>` elements from this bundle |
| `unmount` on a never-mounted container is a no-op | no error |
| Two micro-frontends (or two instances) do not affect each other's styles | unmounting one leaves the other styled |
| Chunk load failure surfaces as a rejected import naming the chunk URL | error boundary shows it |
