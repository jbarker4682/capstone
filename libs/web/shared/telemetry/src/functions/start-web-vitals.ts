import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals';
import { WEB_VITALS_STATE } from '../constants.ts';
import type { TraceRelay } from '../types.ts';
import { instantSpan } from './instant-span.ts';
import { webVitalAttributes } from './web-vital-attributes.ts';

/**
 * Records the Core Web Vitals and FCP and TTFB as one zero-length `browser.web_vital` span per report. Runs once per
 * page: each `on*` call adds observers for the page's lifetime (web-vitals README), so a second call does nothing.
 */
export function startWebVitals(relay: Pick<TraceRelay, 'send'>): void {
  if (WEB_VITALS_STATE.started) {
    return;
  }

  WEB_VITALS_STATE.started = true;
  const report = (metric: Metric): void => relay.send(instantSpan('browser.web_vital', webVitalAttributes(metric)));

  for (const on of [onLCP, onINP, onCLS, onFCP, onTTFB]) {
    on(report);
  }
}
