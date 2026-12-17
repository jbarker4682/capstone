import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import {
  A2UI_REGISTRY,
  isA2UIName,
  PLAN_MAX_COMPONENTS,
  PLAN_TITLE_MAX_LENGTH,
  planComponentName,
  planNeedOf,
  presentationPlan,
  PRESENTATION_PLAN_FORMAT,
  type PlanComponent,
  type PlanComponentName,
} from '../../index.ts';

// Amazon Bedrock structured output's schema limits, as its user guide publishes them
// (docs.aws.amazon.com/bedrock/latest/userguide/structured-output.html, quoted in reviews/phase-1-plan/01-claude.md P2)
const BEDROCK = {
  unsupported: ['minimum', 'maximum', 'multipleOf', 'minLength', 'maxLength', 'oneOf'],
  minItems: [0, 1],
  maxOptionalProperties: 12,
  maxUnionProperties: 16,
};

interface Tally {
  objects: number;
  optional: number;
  unions: number;
  problems: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function walk(node: unknown, where: string, tally: Tally): void {
  if (!isRecord(node)) return;
  for (const keyword of BEDROCK.unsupported) if (keyword in node) tally.problems.push(`${where} uses ${keyword}`);
  const minItems = node['minItems'];
  if (typeof minItems === 'number' && !BEDROCK.minItems.includes(minItems)) tally.problems.push(`${where} has minItems ${minItems}`);
  const properties = node['properties'];
  if (node['type'] === 'object' || isRecord(properties)) {
    tally.objects += 1;
    if (node['additionalProperties'] !== false) tally.problems.push(`${where} allows additional properties`);
  }
  if (isRecord(properties)) {
    const required = node['required'];
    for (const [name, schema] of Object.entries(properties)) {
      if (!(Array.isArray(required) && required.includes(name))) tally.optional += 1;
      if (isRecord(schema) && ('anyOf' in schema || Array.isArray(schema['type']))) tally.unions += 1;
      walk(schema, `${where}.${name}`, tally);
    }
  }
  walk(node['items'], `${where}[]`, tally);
  for (const list of [node['anyOf'], node['allOf']]) {
    if (Array.isArray(list)) list.forEach((option, index) => walk(option, `${where}|${index}`, tally));
  }
  const defs = node['$defs'];
  if (isRecord(defs)) for (const [name, schema] of Object.entries(defs)) walk(schema, `$defs.${name}`, tally);
}

describe('PRESENTATION_PLAN_FORMAT (the schema sent to the model)', () => {
  it("stays inside Bedrock's structured-output limits", () => {
    const tally: Tally = { objects: 0, optional: 0, unions: 0, problems: [] };
    walk(PRESENTATION_PLAN_FORMAT, '$', tally);
    expect(tally.objects).toBeGreaterThan(0);
    expect(tally.problems).toEqual([]);
    expect(tally.optional).toBeLessThanOrEqual(BEDROCK.maxOptionalProperties);
    expect(tally.unions).toBeLessThanOrEqual(BEDROCK.maxUnionProperties);
  });
});

const SEEDS = [1, 2, 3, 4, 5, 6];

// The registry's layouts, which a plan never names: the service lays the plan's components out itself
const NAMES = Object.keys(A2UI_REGISTRY).filter(isA2UIName);
const LAYOUTS = NAMES.filter((name) => A2UI_REGISTRY[name].shows.kind === 'layout');

describe('planComponentName', () => {
  it('lets a plan name every entry that shows a result or an action, and no layout', () => {
    expect(planComponentName.options).toEqual(NAMES.filter((name) => A2UI_REGISTRY[name].shows.kind !== 'layout'));
  });
});

const valid = (plan: unknown) => presentationPlan.safeParse(plan).success;

describe.each(SEEDS)('presentationPlan (the reply, checked; seed %i)', (seed) => {
  const random: RandomSource = randomSource(seed);
  const title = (length: number) => random.word(length, length);
  const component = (name: PlanComponentName): PlanComponent => ({ component: name, [planNeedOf(name)]: random.key() });
  const answered = (components: unknown[], planTitle = title(random.int(1, PLAN_TITLE_MAX_LENGTH))) => ({ outcome: 'answered', title: planTitle, components });
  const some = () => component(random.pick(planComponentName.options));

  it('accepts an answer naming every plan component, and a refusal', () => {
    expect(valid(answered(planComponentName.options.map(component)))).toBe(true);
    expect(valid({ outcome: 'refused', title: title(random.int(1, PLAN_TITLE_MAX_LENGTH)), refusalReason: random.word() })).toBe(true);
  });

  it(`limits the plan's and each component's title to 1-${PLAN_TITLE_MAX_LENGTH} characters`, () => {
    expect(valid(answered([some()], title(PLAN_TITLE_MAX_LENGTH)))).toBe(true);
    expect(valid(answered([some()], title(PLAN_TITLE_MAX_LENGTH + 1)))).toBe(false);
    expect(valid(answered([some()], ''))).toBe(false);
    expect(valid({ outcome: 'refused', title: title(PLAN_TITLE_MAX_LENGTH + 1), refusalReason: random.word() })).toBe(false);
    expect(valid(answered([{ ...some(), title: title(PLAN_TITLE_MAX_LENGTH + 1) }]))).toBe(false);
  });

  it(`takes 1-${PLAN_MAX_COMPONENTS} components`, () => {
    const many = (count: number) => Array.from({ length: count }, some);
    expect(valid(answered(many(0)))).toBe(false);
    expect(valid(answered(many(random.int(1, PLAN_MAX_COMPONENTS))))).toBe(true);
    expect(valid(answered(many(PLAN_MAX_COMPONENTS + 1)))).toBe(false);
  });

  it.each(planComponentName.options)('refuses a %s without what it must name', (name) => {
    const need = planNeedOf(name);
    const result = presentationPlan.safeParse(answered([{ ...component(name), [need]: undefined }]));
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['components', 0, need]]);
  });

  it.each(LAYOUTS)('refuses a %s, which is a layout', (name) => {
    expect(valid(answered([{ component: name }]))).toBe(false);
  });

  it('refuses an unknown outcome and an unknown property', () => {
    expect(valid({ ...answered([some()]), outcome: `${random.word()}0` })).toBe(false);
    expect(valid({ ...answered([some()]), [`${random.key()}0`]: random.word() })).toBe(false);
  });
});
