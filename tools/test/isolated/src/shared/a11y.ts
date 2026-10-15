import axeCore, { type AxeResults, type RunOptions } from 'axe-core';

export const DOM_REQUIRED =
  "Accessibility checks require the DOM environment: use createUnitTestConfig({ environment: 'dom' }) or add // @vitest-environment jsdom to the test file.";

export type AxeRunner = (target: Element | string, options?: RunOptions) => Promise<AxeResults>;

// Without a DOM, axe-core fails with a bare ReferenceError; surface how to fix it instead.
function assertDom(): void {
  if (typeof document === 'undefined') throw new Error(DOM_REQUIRED);
}

// jsdom has no layout engine, so color-contrast results are unreliable there (same default as vi-axe).
function environmentDefaults(): RunOptions {
  return navigator.userAgent.includes('jsdom') ? { rules: { 'color-contrast': { enabled: false } } } : {};
}

function mergeOptions(...options: (RunOptions | undefined)[]): RunOptions {
  return options.reduce<RunOptions>(
    (merged, next) => ({ ...merged, ...next, rules: { ...merged.rules, ...next?.rules } }),
    { resultTypes: ['violations'] },
  );
}

async function run(target: Element | string, options: RunOptions): Promise<AxeResults> {
  assertDom();
  if (typeof target !== 'string') return axeCore.run(target, options);

  const container = document.createElement('div');
  container.innerHTML = target;
  document.body.append(container);
  try {
    return await axeCore.run(container, options);
  } finally {
    container.remove();
  }
}

export const axe: AxeRunner = (target, options) => run(target, mergeOptions(environmentDefaults(), options));

export function configureAxe(defaults: RunOptions): AxeRunner {
  return (target, options) => run(target, mergeOptions(environmentDefaults(), defaults, options));
}

export function toHaveNoViolations(results: AxeResults): { pass: boolean; message: () => string } {
  const { violations } = results;
  return {
    pass: violations.length === 0,
    message: () =>
      violations.length === 0
        ? 'expected accessibility violations, found none'
        : `expected no accessibility violations, found ${violations.length}:\n` +
          violations
            .map((v) => `  ${v.id} (${v.impact ?? 'n/a'}): ${v.help} — ${v.nodes.length} node(s)`)
            .join('\n'),
  };
}
