import { patternString } from './pattern-string.ts';
import { randomSource, type RandomSource } from './random-source.ts';

/** Makes the value at one JSON Pointer of a generated value, for a rule its JSON Schema cannot state. */
export type Override = (random: RandomSource) => unknown;

export interface GenerateOptions {
  readonly seed: number;
  /** Values by JSON Pointer of the generated value; a `*` segment stands for any array index or object key. */
  readonly overrides?: Readonly<Record<string, Override>>;
}

const ATTEMPTS = 100;
// Generated sizes stay small: a bound such as Number.MAX_SAFE_INTEGER is a limit, not a target
const NUMBER_SPAN = 100;
const EXTRA_CHARS = 12;
const EXTRA_ITEMS = 3;
const MAX_DEPTH = 32;
// Text beyond letters, so code that only works for plain keys is found out
const TEXT = [...`abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -_.'é`];
const ANNOTATIONS = new Set(['$schema', '$id', '$comment', 'title', 'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly']);
const KEYWORDS = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'propertyNames',
  'enum',
  'const',
  'anyOf',
  'oneOf',
  'items',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  '$ref',
  '$defs',
]);

type Schema = Readonly<Record<string, unknown>>;
type Path = readonly string[];

interface Standard {
  readonly validate: (value: unknown) => unknown;
  readonly jsonSchema: () => unknown;
}

interface Walk {
  readonly random: RandomSource;
  readonly root: Schema;
  readonly overrides: readonly { readonly at: Path; readonly make: Override }[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const encode = (segment: string) => segment.replaceAll('~', '~0').replaceAll('/', '~1');
const decode = (segment: string) => segment.replaceAll('~1', '/').replaceAll('~0', '~');
const pointer = (path: Path) => path.map((segment) => `/${encode(segment)}`).join('');
const where = (path: Path) => (path.length === 0 ? 'the value' : `the value at ${pointer(path)}`);

function unsupported(path: Path, what: string): TypeError {
  return new TypeError(`generate: ${where(path)} uses ${what}, which generate does not support; supply it through overrides`);
}

const SCHEMA_REFUSED = 'generate: the schema has no Standard Schema `~standard.validate` and `~standard.jsonSchema.output`';

// The handed-in schema is read at run time, as tools-schema reads a domain's schema module: this tool imports no
// schema library and no project of ours
function standardOf(schema: unknown): Standard {
  const standard: unknown = isRecord(schema) ? schema['~standard'] : undefined;
  if (!isRecord(standard)) {throw new TypeError(SCHEMA_REFUSED);}
  const { validate, jsonSchema } = standard;
  const output: unknown = isRecord(jsonSchema) ? jsonSchema['output'] : undefined;
  if (typeof validate !== 'function' || typeof output !== 'function') {throw new TypeError(SCHEMA_REFUSED);}
  return {
    // Reflect.apply keeps each result `unknown`, so it is narrowed before use
    validate: (value) => {
      const result: unknown = Reflect.apply(validate, standard, [value]);
      return result;
    },
    jsonSchema: () => {
      const result: unknown = Reflect.apply(output, jsonSchema, [{ target: 'draft-2020-12' }]);
      return result;
    },
  };
}

type Checked = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly issues: readonly string[] };

function issueText(issue: unknown): string {
  if (!isRecord(issue)) {return String(issue);}
  const message = typeof issue['message'] === 'string' ? issue['message'] : 'refused';
  const segments: readonly unknown[] = Array.isArray(issue['path']) ? issue['path'] : [];
  const path = segments.map((segment) => String(isRecord(segment) ? segment['key'] : segment));
  return `${where(path)}: ${message}`;
}

function checked(result: unknown): Checked {
  if (!isRecord(result)) {throw new TypeError('generate: the schema’s validate returned no result');}
  if (typeof result['then'] === 'function') {throw new TypeError('generate: the schema validates asynchronously, which generate does not support');}
  const issues: unknown = result['issues'];
  if (issues === undefined) {return { ok: true, value: result['value'] };}
  const list: readonly unknown[] = Array.isArray(issues) ? issues : [issues];
  return { ok: false, issues: list.map(issueText) };
}

function numberKeyword(node: Schema, key: string, path: Path): number | undefined {
  const value = node[key];
  if (value === undefined) {return undefined;}
  if (typeof value !== 'number') {throw unsupported(path, `a "${key}" that is not a number`);}
  return value;
}

function listKeyword(node: Schema, key: string, path: Path): readonly unknown[] | undefined {
  const value = node[key];
  if (value === undefined) {return undefined;}
  if (!Array.isArray(value) || value.length === 0) {throw unsupported(path, `a "${key}" that is not a non-empty list`);}
  const list: readonly unknown[] = value;
  return list;
}

// Bounds limit a value, they do not aim it: an open side gets a small span, and a bound is drawn often, since
// bounds are where code breaks
function boundedInt(random: RandomSource, path: Path, low: number, high: number, span: number): number {
  if (low > high) {throw new RangeError(`generate: ${where(path)} has no whole number between its bounds`);}
  const open = low === -Infinity && high === Infinity;
  const from = low === -Infinity ? (open ? -span : high - span) : low;
  const to = high === Infinity ? (open ? span : from + span) : Math.min(high, from + span);
  const draw = random.next();
  if (draw < 0.2) {return from;}
  if (draw < 0.4) {return to;}
  return random.int(from, to);
}

function sizeOf(node: Schema, path: Path, random: RandomSource, keys: readonly [string, string], extra: number): number {
  const [minKey, maxKey] = keys;
  const low = numberKeyword(node, minKey, path) ?? 0;
  return boundedInt(random, path, low, numberKeyword(node, maxKey, path) ?? low + extra, extra);
}

function integerOf(node: Schema, path: Path, random: RandomSource): number {
  const minimum = numberKeyword(node, 'minimum', path);
  const maximum = numberKeyword(node, 'maximum', path);
  const above = numberKeyword(node, 'exclusiveMinimum', path);
  const below = numberKeyword(node, 'exclusiveMaximum', path);
  const low = Math.max(minimum === undefined ? -Infinity : Math.ceil(minimum), above === undefined ? -Infinity : Math.floor(above) + 1);
  const high = Math.min(maximum === undefined ? Infinity : Math.floor(maximum), below === undefined ? Infinity : Math.ceil(below) - 1);
  return boundedInt(random, path, low, high, NUMBER_SPAN);
}

function numberOf(node: Schema, path: Path, random: RandomSource): number {
  const whole = integerOf(node, path, random);
  const maximum = numberKeyword(node, 'maximum', path) ?? Infinity;
  const below = numberKeyword(node, 'exclusiveMaximum', path) ?? Infinity;
  // Half the numbers carry a fraction, unless it would pass the upper bound
  const fractional = whole + random.int(1, 99) / 100;
  return random.bool() || fractional > maximum || fractional >= below ? whole : fractional;
}

const FORMATS: Readonly<Record<string, (random: RandomSource) => string>> = {
  date: (random) => random.date(),
  'date-time': (random) => random.timestamp(),
  uuid: (random) => patternString('^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$', random),
};

function stringOf(node: Schema, path: Path, random: RandomSource): string {
  const pattern = node['pattern'];
  if (pattern !== undefined) {
    if (typeof pattern !== 'string') {throw unsupported(path, 'a "pattern" that is not a string');}
    return patternString(pattern, random);
  }
  const format = node['format'];
  if (format !== undefined) {
    const make = typeof format === 'string' && Object.hasOwn(FORMATS, format) ? FORMATS[format] : undefined;
    if (make === undefined) {throw unsupported(path, `the format ${JSON.stringify(format)}`);}
    return make(random);
  }
  return Array.from({ length: sizeOf(node, path, random, ['minLength', 'maxLength'], EXTRA_CHARS) }, () => random.pick(TEXT)).join('');
}

function arrayOf(node: Schema, path: Path, walk: Walk, depth: number): unknown[] {
  const items: unknown = node['items'] ?? true;
  const length = sizeOf(node, path, walk.random, ['minItems', 'maxItems'], EXTRA_ITEMS);
  return Array.from({ length }, (_, index) => valueOf(items, [...path, String(index)], walk, depth + 1));
}

function objectOf(node: Schema, path: Path, walk: Walk, depth: number): Record<string, unknown> {
  const properties: unknown = node['properties'] ?? {};
  if (!isRecord(properties)) {throw unsupported(path, 'a "properties" that is not an object');}
  const required = new Set((listKeyword(node, 'required', path) ?? []).map(String));
  const missing = [...required].find((name) => !Object.hasOwn(properties, name));
  if (missing !== undefined) {throw unsupported(path, `the required "${missing}" with no schema in "properties"`);}
  const entries: [string, unknown][] = [];
  for (const [name, schema] of Object.entries(properties)) {
    // An optional property is left out half the time
    if (required.has(name) || walk.random.bool()) {entries.push([name, valueOf(schema, [...path, name], walk, depth + 1)]);}
  }
  const extra: unknown = node['additionalProperties'];
  // A record: a schema for every other key. `true` or no keyword allows other keys; none are added
  if (extra !== undefined && typeof extra !== 'boolean') {
    const names: unknown = node['propertyNames'];
    const taken = new Set(entries.map(([name]) => name));
    for (let index = walk.random.int(0, EXTRA_ITEMS); index > 0; index -= 1) {
      const name = names === undefined ? walk.random.key() : generated(names, path, walk, depth + 1);
      if (typeof name !== 'string') {throw unsupported(path, 'a "propertyNames" schema that makes something other than strings');}
      if (taken.has(name)) {continue;}
      taken.add(name);
      entries.push([name, valueOf(extra, [...path, name], walk, depth + 1)]);
    }
  }
  // fromEntries makes own properties, even for a key such as `__proto__`
  return Object.fromEntries(entries);
}

function anyValue(random: RandomSource): unknown {
  return random.pick([() => null, () => random.bool(), () => random.int(-NUMBER_SPAN, NUMBER_SPAN), () => random.word(0)])();
}

const TYPES: Readonly<Record<string, (node: Schema, path: Path, walk: Walk, depth: number) => unknown>> = {
  null: () => null,
  boolean: (_node, _path, walk) => walk.random.bool(),
  integer: (node, path, walk) => integerOf(node, path, walk.random),
  number: (node, path, walk) => numberOf(node, path, walk.random),
  string: (node, path, walk) => stringOf(node, path, walk.random),
  array: arrayOf,
  object: objectOf,
};

// Without `type`, the keywords say which kind of value the schema constrains
const IMPLIED_TYPES: readonly (readonly [string, readonly string[]])[] = [
  ['object', ['properties', 'required', 'additionalProperties', 'propertyNames']],
  ['array', ['items', 'minItems', 'maxItems']],
  ['string', ['minLength', 'maxLength', 'pattern', 'format']],
  ['number', ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum']],
];

function typeOf(node: Schema, path: Path, random: RandomSource): string | undefined {
  const declared = node['type'];
  if (declared === undefined) {return IMPLIED_TYPES.find(([, keys]) => keys.some((key) => Object.hasOwn(node, key)))?.[0];}
  const options: readonly unknown[] = Array.isArray(declared) ? declared : [declared];
  const type = random.pick(options.length > 0 ? options : [undefined]);
  if (typeof type !== 'string' || !Object.hasOwn(TYPES, type)) {throw unsupported(path, `the type ${JSON.stringify(type)}`);}
  return type;
}

function resolved(ref: unknown, root: Schema, path: Path): unknown {
  if (typeof ref !== 'string' || (ref !== '#' && !ref.startsWith('#/'))) {throw unsupported(path, `the $ref ${JSON.stringify(ref)}, not a local one`);}
  let target: unknown = root;
  for (const segment of ref === '#' ? [] : ref.slice(2).split('/').map(decode)) {
    if (!isRecord(target) || !Object.hasOwn(target, segment)) {throw new TypeError(`generate: the $ref ${ref} at ${pointer(path)} points at nothing`);}
    target = target[segment];
  }
  return target;
}

// One value for one schema, with no override at this path
function generated(node: unknown, path: Path, walk: Walk, depth: number): unknown {
  if (depth > MAX_DEPTH) {throw unsupported(path, `a schema nested or recursive past ${MAX_DEPTH} levels`);}
  if (node === true) {return anyValue(walk.random);}
  if (!isRecord(node)) {throw new TypeError(`generate: ${where(path)} has a schema that no value fits`);}
  const keywords = Object.keys(node).filter((key) => !ANNOTATIONS.has(key));
  const strange = keywords.find((key) => !KEYWORDS.has(key));
  if (strange !== undefined) {throw unsupported(path, `the keyword "${strange}"`);}
  const constraining = keywords.filter((key) => key !== '$defs');
  // A combinator or reference with other keywords beside it would need both applied; generate applies one
  const single = (key: string) => {
    if (constraining.length > 1) {throw unsupported(path, `"${key}" with other keywords beside it`);}
  };
  if (Object.hasOwn(node, '$ref')) {
    single('$ref');
    return valueOf(resolved(node['$ref'], walk.root, path), path, walk, depth + 1);
  }
  if (Object.hasOwn(node, 'const')) {return node['const'];}
  const choices = listKeyword(node, 'enum', path);
  if (choices !== undefined) {return walk.random.pick(choices);}
  const union = listKeyword(node, 'anyOf', path) ?? listKeyword(node, 'oneOf', path);
  if (union !== undefined) {
    single(Object.hasOwn(node, 'anyOf') ? 'anyOf' : 'oneOf');
    return generated(walk.random.pick(union), path, walk, depth + 1);
  }
  const type = typeOf(node, path, walk.random);
  const make = type === undefined ? undefined : TYPES[type];
  return make === undefined ? anyValue(walk.random) : make(node, path, walk, depth);
}

function valueOf(node: unknown, path: Path, walk: Walk, depth: number): unknown {
  const override = walk.overrides.find(({ at }) => at.length === path.length && at.every((segment, index) => segment === '*' || segment === path[index]));
  return override === undefined ? generated(node, path, walk, depth) : override.make(walk.random);
}

function compiled(overrides: GenerateOptions['overrides']): Walk['overrides'] {
  return Object.entries(overrides ?? {}).map(([at, make]) => {
    if (at !== '' && !at.startsWith('/')) {throw new TypeError(`generate: the override ${JSON.stringify(at)} is not a JSON Pointer`);}
    return { at: at === '' ? [] : at.slice(1).split('/').map(decode), make };
  });
}

/**
 * Random data that fits the schema the caller hands in, for tests that must hold for any data their interface
 * accepts. It reads the schema's Standard Schema JSON Schema and walks a fixed set of keywords; every candidate then
 * goes through the schema's own `validate`, which also applies rules JSON Schema cannot state (such as zod's `.refine`),
 * and a refused one is drawn again. Returns the validated output, `unknown` to this tool: the caller parses it with
 * its own schema for the type. The same seed gives the same value.
 */
export function generate(schema: unknown, options: GenerateOptions): unknown {
  const standard = standardOf(schema);
  const root = standard.jsonSchema();
  if (!isRecord(root)) {throw new TypeError('generate: the schema’s JSON Schema is not an object');}
  const walk: Walk = { random: randomSource(options.seed), root, overrides: compiled(options.overrides) };
  let refused: readonly string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const result = checked(standard.validate(valueOf(root, [], walk, 0)));
    if (result.ok) {return result.value;}
    refused = result.issues;
  }
  throw new Error(
    `generate: no value passed the schema in ${ATTEMPTS} attempts (seed ${options.seed}); the last one was refused: ${refused.join('; ')}. ` +
      'Supply the refused values through overrides, or tighten the schema if it states less than its rules.',
  );
}
