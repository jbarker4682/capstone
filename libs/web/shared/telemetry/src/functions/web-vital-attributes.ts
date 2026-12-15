import type { Metric } from 'web-vitals';
import type { SpanAttributes } from '../types.ts';
import { sessionId } from './session-id.ts';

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
