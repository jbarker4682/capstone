import { useSyncExternalStore } from 'react';
import { defaultDesignSystem, isDesignSystemKey, type DesignSystemKey } from './systems.ts';

/**
 * The page's design-system choice, on `<html>`: the host sets it and every micro-frontend's root follows it. An
 * attribute rather than a mount setting, so it needs no federation contract change, switches without a remount, and
 * a root on an older library version that lacks the option falls back to its default (ADR 0092).
 */
export const PAGE_DESIGN_SYSTEM_ATTRIBUTE = 'data-ds-system';

export function setPageDesignSystem(key: DesignSystemKey): void {
  document.documentElement.setAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE, key);
}

function readPageDesignSystem(): DesignSystemKey {
  const value = document.documentElement.getAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE);
  return isDesignSystemKey(value) ? value : defaultDesignSystem;
}

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [PAGE_DESIGN_SYSTEM_ATTRIBUTE] });
  return () => observer.disconnect();
}

/** The page's chosen option, or the default when none is set or the value is not a registered option. */
export function usePageDesignSystem(): DesignSystemKey {
  return useSyncExternalStore(subscribe, readPageDesignSystem);
}
