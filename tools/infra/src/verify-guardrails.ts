import type { Budget } from '@aws-sdk/client-budgets';
import type { AnomalyMonitor, AnomalySubscription, Expression } from '@aws-sdk/client-cost-explorer';

/** The account's monthly cost ceiling and the anomaly alert threshold, both set up by hand (FR-012). */
export const BUDGET_CEILING_USD = 50;
export const ANOMALY_THRESHOLD_USD = 5;

/** The account's cost settings, read through the injected AWS calls (tests pass fakes). */
export interface GuardrailReads {
  readonly budgets: () => Promise<readonly Budget[]>;
  readonly monitors: () => Promise<readonly AnomalyMonitor[]>;
  readonly subscriptions: () => Promise<readonly AnomalySubscription[]>;
}

export interface GuardrailResult {
  readonly ok: boolean;
  /** What was found, or what is missing; names and ARNs only. */
  readonly lines: readonly string[];
}

function isCeilingBudget(budget: Budget): boolean {
  const limit = budget.BudgetLimit;
  return (
    budget.BudgetType === 'COST' &&
    budget.TimeUnit === 'MONTHLY' &&
    limit?.Unit === 'USD' &&
    limit.Amount !== undefined &&
    Number(limit.Amount) > 0 &&
    Number(limit.Amount) <= BUDGET_CEILING_USD
  );
}

// The absolute dollar thresholds an expression alerts at: a top-level dimension, or any branch of an OR (an AND or
// NOT narrows the alert, so it does not prove an alert at that amount)
function absoluteThresholds(expression: Expression | undefined): number[] {
  if (expression === undefined) {return [];}
  const dimension = expression.Dimensions;
  const own = dimension?.Key === 'ANOMALY_TOTAL_IMPACT_ABSOLUTE' ? (dimension.Values ?? []).map(Number) : [];
  return [...own, ...(expression.Or ?? []).flatMap(absoluteThresholds)];
}

function alertsAtThreshold(subscription: AnomalySubscription, monitorArns: ReadonlySet<string>): boolean {
  const watches = (subscription.MonitorArnList ?? []).some((arn) => monitorArns.has(arn));
  // ThresholdExpression only: the API reference marks Threshold deprecated and treats it as shorthand for an
  // absolute ThresholdExpression
  const amounts = absoluteThresholds(subscription.ThresholdExpression);
  return watches && amounts.some((amount) => Number.isFinite(amount) && amount <= ANOMALY_THRESHOLD_USD);
}

/**
 * Checks the hand-made guardrails exist (contract AWS 1.2): a monthly COST budget of at most $50 and an anomaly
 * monitor with an alert subscription at $5 or less (critique R3-C12, R4-C8). Reads only; never creates either.
 */
export async function verifyGuardrails(reads: GuardrailReads): Promise<GuardrailResult> {
  const [budgets, monitors, subscriptions] = await Promise.all([reads.budgets(), reads.monitors(), reads.subscriptions()]);
  const lines: string[] = [];
  const budget = budgets.find(isCeilingBudget);
  if (budget === undefined) {lines.push(`missing: a monthly COST budget of at most ${BUDGET_CEILING_USD} USD`);}
  else {lines.push(`budget: ${budget.BudgetName ?? '(unnamed)'} (${budget.BudgetLimit?.Amount ?? '?'} USD a month)`);}

  const monitorArns = new Set(monitors.flatMap((monitor) => (monitor.MonitorArn === undefined ? [] : [monitor.MonitorArn])));
  const subscription = subscriptions.find((candidate) => alertsAtThreshold(candidate, monitorArns));
  if (monitorArns.size === 0) {lines.push('missing: a cost anomaly monitor');}
  if (subscription === undefined) {
    lines.push(`missing: an anomaly alert subscription on a monitor at ${ANOMALY_THRESHOLD_USD} USD or less`);
  } else {
    lines.push(`anomaly alert: ${subscription.SubscriptionName ?? '(unnamed)'} on ${(subscription.MonitorArnList ?? []).join(', ')}`);
  }
  return { ok: budget !== undefined && subscription !== undefined, lines };
}
