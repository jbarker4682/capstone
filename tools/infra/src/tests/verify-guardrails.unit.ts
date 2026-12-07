import type { Budget } from '@aws-sdk/client-budgets';
import type { AnomalyMonitor, AnomalySubscription } from '@aws-sdk/client-cost-explorer';
import { BUDGET_CEILING_USD, verifyGuardrails } from '../verify-guardrails.ts';

// The ceiling as the budget API writes amounts, and an amount just over it
const CEILING = `${BUDGET_CEILING_USD}.0`;
const OVER = String(BUDGET_CEILING_USD + 5);

// The hand-made guardrails are found or named as missing; nothing is created (contract AWS 1.2, R3-C12, R4-C8). The
// monitors are in a placeholder account
const MONITOR_ARN = 'arn:aws:ce::123456789012:anomalymonitor/abc';
const OTHER_MONITOR_ARN = 'arn:aws:ce::123456789012:anomalymonitor/other';

const budget = (amount: string, overrides: Partial<Budget> = {}): Budget => ({
  BudgetName: 'capstone-monthly',
  BudgetType: 'COST',
  TimeUnit: 'MONTHLY',
  BudgetLimit: { Amount: amount, Unit: 'USD' },
  ...overrides,
});

const monitor: AnomalyMonitor = { MonitorArn: MONITOR_ARN, MonitorName: 'services', MonitorType: 'DIMENSIONAL' };

const subscription = (value: string, overrides: Partial<AnomalySubscription> = {}): AnomalySubscription => ({
  SubscriptionName: 'capstone-alerts',
  MonitorArnList: [MONITOR_ARN],
  Subscribers: [],
  Frequency: 'DAILY',
  ThresholdExpression: { Dimensions: { Key: 'ANOMALY_TOTAL_IMPACT_ABSOLUTE', MatchOptions: ['GREATER_THAN_OR_EQUAL'], Values: [value] } },
  ...overrides,
});

function reads(budgets: Budget[], monitors: AnomalyMonitor[], subscriptions: AnomalySubscription[]) {
  return {
    budgets: () => Promise.resolve(budgets),
    monitors: () => Promise.resolve(monitors),
    subscriptions: () => Promise.resolve(subscriptions),
  };
}

describe('verifyGuardrails', () => {
  it('passes with a monthly cost budget at the ceiling and a $5 alert on a monitor, naming both', async () => {
    const result = await verifyGuardrails(reads([budget(CEILING)], [monitor], [subscription('5')]));
    expect(result).toEqual({
      ok: true,
      lines: [`budget: capstone-monthly (${CEILING} USD a month)`, `anomaly alert: capstone-alerts on ${MONITOR_ARN}`],
    });
  });

  it('accepts a lower budget and a lower alert, and an alert inside an OR', async () => {
    const or = subscription('5', {
      ThresholdExpression: {
        Or: [
          { Dimensions: { Key: 'ANOMALY_TOTAL_IMPACT_PERCENTAGE', Values: ['50'] } },
          { Dimensions: { Key: 'ANOMALY_TOTAL_IMPACT_ABSOLUTE', Values: ['3'] } },
        ],
      },
    });
    expect((await verifyGuardrails(reads([budget('10')], [monitor], [or]))).ok).toBe(true);
  });

  it.each<[string, Budget]>([
    ['over the ceiling', budget(OVER)],
    ['not monthly', budget(CEILING, { TimeUnit: 'ANNUALLY' })],
    ['not a cost budget', budget(CEILING, { BudgetType: 'USAGE' })],
    ['not in dollars', budget(CEILING, { BudgetLimit: { Amount: CEILING, Unit: 'GBP' } })],
  ])('names the budget as missing when the only one is %s', async (_case, only) => {
    const result = await verifyGuardrails(reads([only], [monitor], [subscription('5')]));
    expect(result.ok).toBe(false);
    expect(result.lines).toContain(`missing: a monthly COST budget of at most ${BUDGET_CEILING_USD} USD`);
  });

  it.each<[string, AnomalyMonitor[], AnomalySubscription[]]>([
    ['no monitor', [], [subscription('5')]],
    ['no subscription', [monitor], []],
    ['an alert above $5', [monitor], [subscription('10')]],
    ['an alert on another monitor', [monitor], [subscription('5', { MonitorArnList: [OTHER_MONITOR_ARN] })]],
    ['only a percentage alert', [monitor], [subscription('5', { ThresholdExpression: { Dimensions: { Key: 'ANOMALY_TOTAL_IMPACT_PERCENTAGE', Values: ['5'] } } })]],
  ])('names the anomaly alert as missing with %s', async (_case, monitors, subscriptions) => {
    const result = await verifyGuardrails(reads([budget(CEILING)], monitors, subscriptions));
    expect(result.ok).toBe(false);
    expect(result.lines).toContain('missing: an anomaly alert subscription on a monitor at 5 USD or less');
  });
});
