import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

// tools/infra/src/ is three levels below the workspace root
export const WORKSPACE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export type YamlMap = Readonly<Record<string, unknown>>;

export function isYamlMap(value: unknown): value is YamlMap {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface WorkflowStep {
  readonly id: string | undefined;
  readonly name: string | undefined;
  readonly uses: string | undefined;
  readonly run: string | undefined;
  readonly if: string | undefined;
  readonly with: YamlMap;
  readonly env: YamlMap;
  readonly shell: string | undefined;
  readonly continueOnError: unknown;
}

export interface WorkflowJob {
  readonly if: string | undefined;
  /** `needs:`: a job name or a list of them, as written. */
  readonly needs: unknown;
  /** `environment:`: a name, or a mapping with `name` and `url`, as written. */
  readonly environment: unknown;
  readonly permissions: YamlMap | undefined;
  readonly timeoutMinutes: unknown;
  /** `outputs:`: the values the job passes to other jobs, as written; undefined when it has none. */
  readonly outputs: unknown;
  readonly env: YamlMap;
  readonly steps: readonly WorkflowStep[];
}

/** A GitHub Actions workflow file, parsed as YAML and narrowed to the fields the workflow tests read. */
export interface Workflow {
  /** The whole parsed document, for checks over every value. */
  readonly document: YamlMap;
  readonly on: YamlMap;
  readonly concurrency: YamlMap | undefined;
  readonly permissions: YamlMap | undefined;
  readonly jobs: ReadonlyMap<string, WorkflowJob>;
}

function fail(file: string, message: string): never {
  throw new Error(`${file}: ${message}`);
}

function optionalString(map: YamlMap, key: string, file: string): string | undefined {
  const value = map[key];
  if (value === undefined || typeof value === 'string') {return value;}
  return fail(file, `'${key}' must be a string`);
}

function optionalMap(map: YamlMap, key: string, file: string): YamlMap | undefined {
  const value = map[key];
  if (value === undefined || isYamlMap(value)) {return value;}
  return fail(file, `'${key}' must be a mapping`);
}

function requiredMap(map: YamlMap, key: string, file: string): YamlMap {
  return optionalMap(map, key, file) ?? fail(file, `'${key}' is missing`);
}

function parseStep(raw: unknown, file: string): WorkflowStep {
  if (!isYamlMap(raw)) {return fail(file, 'every step must be a mapping');}
  return {
    id: optionalString(raw, 'id', file),
    name: optionalString(raw, 'name', file),
    uses: optionalString(raw, 'uses', file),
    run: optionalString(raw, 'run', file),
    if: optionalString(raw, 'if', file),
    with: optionalMap(raw, 'with', file) ?? {},
    env: optionalMap(raw, 'env', file) ?? {},
    shell: optionalString(raw, 'shell', file),
    continueOnError: raw['continue-on-error'],
  };
}

function parseJob(raw: unknown, file: string): WorkflowJob {
  if (!isYamlMap(raw)) {return fail(file, 'every job must be a mapping');}
  const steps = raw['steps'];
  if (!Array.isArray(steps)) {return fail(file, "every job needs a 'steps' list");}
  return {
    if: optionalString(raw, 'if', file),
    needs: raw['needs'],
    environment: raw['environment'],
    permissions: optionalMap(raw, 'permissions', file),
    timeoutMinutes: raw['timeout-minutes'],
    outputs: raw['outputs'],
    env: optionalMap(raw, 'env', file) ?? {},
    steps: steps.map((step: unknown) => parseStep(step, file)),
  };
}

/** Reads `.github/workflows/<file>` from the workspace root. */
export function readWorkflow(file: string): Workflow {
  const document: unknown = parse(readFileSync(join(WORKSPACE_ROOT, '.github', 'workflows', file), 'utf8'));
  if (!isYamlMap(document)) {return fail(file, 'expected a mapping at the top level');}
  const jobs = requiredMap(document, 'jobs', file);
  return {
    document,
    on: requiredMap(document, 'on', file),
    concurrency: optionalMap(document, 'concurrency', file),
    permissions: optionalMap(document, 'permissions', file),
    jobs: new Map(Object.entries(jobs).map(([name, job]) => [name, parseJob(job, file)])),
  };
}

export function jobOf(workflow: Workflow, name: string): WorkflowJob {
  return workflow.jobs.get(name) ?? fail('workflow', `no job '${name}'`);
}

/** Every string value anywhere in a parsed YAML value (mapping keys excluded). */
export function stringValues(value: unknown): string[] {
  if (typeof value === 'string') {return [value];}
  if (Array.isArray(value)) {return value.flatMap((item: unknown) => stringValues(item));}
  if (isYamlMap(value)) {return Object.values(value).flatMap((item) => stringValues(item));}
  return [];
}
