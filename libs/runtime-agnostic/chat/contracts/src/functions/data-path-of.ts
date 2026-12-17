/**
 * Where a component's property keeps its data in the surface's data model, as a JSON Pointer. Internal: not exported
 * from the library.
 */
export function dataPathOf(componentId: string, binding: string): string {
  return `/components/${componentId}/${binding}`;
}
