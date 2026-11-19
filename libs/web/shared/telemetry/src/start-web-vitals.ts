import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals';
import { sessionId } from './session-id.ts';
import type { SpanAttributes } from './span-attributes.ts';
import { instantSpan } from './start-span.ts';
import type { TraceRelay } from './trace-relay.ts';

let started = false;

/** A Web Vitals report as the OpenTelemetry browser event's attributes, linked to the page's other spans by session. */
export function webVitalAttributes(metric: Metric): SpanAttributes {
  return {
    'session.id': sessionId(),
    'browser.web_vital.name': metric.name,
    'browser.web_vital.value': metric.value,
    'browser.web_vital.delta': metric.delta,
    'browser.web_vital.id': metric.id,
    'browser.web_vital.rating': metric.rating,
    'browser.web_vital.navigation_type': metric.navigationType,
  };
}

/**
 * Records the Core Web Vitals and FCP and TTFB as one zero-length `browser.web_vital` span per report. Runs once per
 * page: each `on*` call adds observers for the page's lifetime (web-vitals README), so a second call does nothing.
 */
export function startWebVitals(relay: Pick<TraceRelay, 'send'>): void {
  if (started) return;
  started = true;
  const report = (metric: Metric): void => relay.send(instantSpan('browser.web_vital', webVitalAttributes(metric)));
  for (const on of [onLCP, onINP, onCLS, onFCP, onTTFB]) on(report);
}
