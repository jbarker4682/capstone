import { axe as viAxe, configureAxe as viConfigureAxe } from 'vi-axe';

export const DOM_REQUIRED =
  "Accessibility checks require the DOM environment: use createUnitTestConfig({ environment: 'dom' }) or add // @vitest-environment jsdom to the test file.";

// vi-axe fails with a bare ReferenceError in node; surface how to fix it instead.
function assertDom(): void {
  if (typeof document === 'undefined') throw new Error(DOM_REQUIRED);
}

// Typed via vi-axe's own exports: an inferred return type names axe-core (only a transitive dep of
// vi-axe), which pnpm doesn't link here, so declaration emit fails with TS2883 (non-portable type).
// Alternative if consumers need axe-core's result types by name: add axe-core as a direct
// dependency of tools-test-unit, kept on the same version vi-axe resolves to avoid duplicate types.
// A peerDependency would not work: pnpm wouldn't link it here and it would push axe-core onto
// every consumer (spec 002 FR-012).
export type AxeRunner = (...args: Parameters<typeof viAxe>) => ReturnType<typeof viAxe>;

export const axe: AxeRunner = async (...args) => {
  assertDom();
  return viAxe(...args);
};

export function configureAxe(...options: Parameters<typeof viConfigureAxe>): AxeRunner {
  const run = viConfigureAxe(...options);
  return async (...args) => {
    assertDom();
    return run(...args);
  };
}
