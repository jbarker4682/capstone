import type { Resolver } from '@terrazzo/parser';

export const THEMES = ['light', 'dark'] as const;

export const THEME_MODIFIER_MESSAGE =
  "design-tokens: the resolver needs a 'theme' modifier with contexts 'light' and 'dark'";

// Terrazzo lets a token missing from one theme fall back silently, and its build error for a broken
// alias does not name the alias; applying each theme first surfaces both precisely
export function checkThemes(resolver: Resolver): void {
  const contexts = Object.keys(resolver.source.modifiers?.['theme']?.contexts ?? {}).sort();
  if (contexts.join() !== [...THEMES].sort().join()) {throw new Error(THEME_MODIFIER_MESSAGE);}

  const ids = Object.fromEntries(THEMES.map((theme) => [theme, new Set(Object.keys(resolver.apply({ theme })))]));
  const missing = THEMES.flatMap((theme) =>
    THEMES.filter((other) => other !== theme).flatMap((other) =>
      [...(ids[other] ?? [])].filter((id) => !ids[theme]?.has(id)).map((id) => `${id} (${theme})`),
    ),
  );
  if (missing.length > 0) {throw new Error(`design-tokens: missing from a theme: ${missing.sort().join(', ')}`);}
}