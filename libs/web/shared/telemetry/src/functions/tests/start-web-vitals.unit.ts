import { tracePayload, type BrowserSpanInput } from 'runtime-agnostic-shared-telemetry-contracts';
import type { Metric } from 'web-vitals';
import { sessionId } from '../session-id.ts';
import { startWebVitals } from '../start-web-vitals.ts';

// web-vitals is the boundary: its observers need a real page, so each on* records the callback it is given
const callbacks = vi.hoisted(() => {
  const lists: Record<string, ((metric: Metric) => void)[]> = { LCP: [], INP: [], CLS: [], FCP: [], TTFB: [] };

  return lists;
});
vi.mock('web-vitals', () => ({
  onLCP: (callback: (metric: Metric) => void) => callbacks['LCP']?.push(callback),
  onINP: (callback: (metric: Metric) => void) => callbacks['INP']?.push(callback),
  onCLS: (callback: (metric: Metric) => void) => callbacks['CLS']?.push(callback),
  onFCP: (callback: (metric: Metric) => void) => callbacks['FCP']?.push(callback),
  onTTFB: (callback: (metric: Metric) => void) => callbacks['TTFB']?.push(callback),
}));

describe('startWebVitals', () => {
  it('turns each report into one zero-length span of its fields, and registers only once per page', () => {
    const sent: BrowserSpanInput[] = [];
    startWebVitals({ send: (span) => sent.push(span) });
    startWebVitals({ send: (span) => sent.push(span) });
    expect(Object.values(callbacks).map((list) => list.length)).toEqual([1, 1, 1, 1, 1]);

    const metric: Metric = { name: 'LCP', value: 1234.5, delta: 1234.5, id: 'v5-1', rating: 'good', navigationType: 'navigate', navigationId: 0, entries: [] };
    callbacks['LCP']?.[0]?.(metric);
    const [span] = sent;
    expect(span?.name).toBe('browser.web_vital');
    expect(span?.attributes).toEqual({
      'session.id': sessionId(),
      'browser.web_vital.name': metric.name,
      'browser.web_vital.value': metric.value,
      'browser.web_vital.delta': metric.delta,
      'browser.web_vital.id': metric.id,
      'browser.web_vital.rating': metric.rating,
      'browser.web_vital.navigation_type': metric.navigationType,
    });
    expect(span?.endTimeUnixNano).toBe(span?.startTimeUnixNano);
    expect(tracePayload.safeParse({ spans: sent }).success).toBe(true);
  });
});
