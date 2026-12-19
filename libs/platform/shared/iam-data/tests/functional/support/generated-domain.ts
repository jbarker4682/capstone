import { getTableColumns } from 'drizzle-orm';
import type { PgColumn, PgColumnBuilderBase, PgTable } from 'drizzle-orm/pg-core';
import { groupName, roleBase, type Access } from 'platform-shared-postgres';
import type { ColumnType } from 'runtime-agnostic-shared-data-contracts';
import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { column, date, domain, integer, numeric, table, text, timestamp, uuid, type ColumnMeta, type ColumnRules, type Domain, type TableRead } from '../../../src/helpers/index.ts';

// Generated domains, tables, columns and values for iam-data's tests, unit and functional, so each helper is shown to
// work for any schema its rules accept, never for one hand-picked example. Every name fits the helpers' name rules and
// belongs to no real domain: a domain is `t` plus two or three letters (#235). Lives under tests/functional, which the
// functional tsconfig includes and whose runner takes only `*.test.ts`; unit tests import it too.

/** The seeds each generated test runs with; a failing case is replayed from the seed in its name. */
export const SEEDS: readonly number[] = [1, 2, 3, 4, 5, 6];

/** A column's key in the schema module and its SQL name. */
export interface GeneratedName {
  readonly key: string;
  readonly name: string;
}

/** The names and values one seed gives. */
export interface Names {
  readonly seed: number;
  readonly random: RandomSource;
  /** `t` plus two or three letters, unused so far in this test file. */
  readonly domain: () => string;
  /** A plural snake_case table name, unused so far in this test file. */
  readonly table: () => string;
  /** A camelCase key and its snake_case name, unused so far in this test file. */
  readonly column: () => GeneratedName;
  /** An action name, unused so far: action names are global across domains, so it carries the seed. */
  readonly action: () => string;
  /** Lower-case letters, 3 to 8 of them. */
  readonly word: () => string;
}

// The helpers keep users tables by domain name and actions by name for the whole module graph, so within one test file
// a name is never drawn twice
const taken = new Set<string>();

function fresh(kind: string, draw: () => string): string {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const name = draw();
    if (!taken.has(`${kind}:${name}`)) {
      taken.add(`${kind}:${name}`);
      return name;
    }
  }
  throw new Error(`no unused ${kind} name left`);
}

const capitalized = (word: string) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;

export function generatedNames(seed: number): Names {
  const random = randomSource(seed);
  const word = () => random.word(3, 8);
  let actions = 0;
  return {
    seed,
    random,
    domain: () => fresh('domain', () => `t${random.word(2, 3)}`),
    table: () => fresh('table', () => `${word()}s`),
    // One or two words of three letters or more: the helpers' own keys (createdAt, ownerUserId, ...) and SQL names
    // (created_at, owner_user_id, ...) each have a part of two letters or three parts, so a generated one never equals them
    column: () => {
      // Each attempt draws its own words, so a name already taken is followed by a new one, not the same one again
      const key = fresh('column', () => {
        const parts = random.bool() ? [word()] : [word(), word()];
        return parts.map((part, index) => (index === 0 ? part : capitalized(part))).join('');
      });
      return { key, name: key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`) };
    },
    action: () => {
      actions += 1;
      return fresh('action', () => `${word()}S${seed}N${actions}`);
    },
    word,
  };
}

/** A group of a domain for one kind of access, named as a real domain's groups are, so a test tenant can log in as it. */
export const groupOf = (owner: Domain, access: Access): string => groupName(roleBase(owner.name, access));

/** A generated domain with its users table, which every user column of its tables references. */
export function generatedDomain(names: Names, options: { readonly dependsOn?: readonly string[]; readonly reads?: Readonly<Record<string, readonly TableRead[]>> } = {}) {
  const owner = domain(names.domain(), options);
  const users = table(owner, names.table(), { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });
  return { domain: owner, users, reader: groupOf(owner, 'reader'), writer: groupOf(owner, 'writer') };
}

/** A generated column: its name, type, nullability, and the rules and meta `column()` takes. */
export interface ColumnSpec extends GeneratedName {
  readonly type: ColumnType;
  readonly notNull: boolean;
  readonly rules: ColumnRules;
  readonly meta: ColumnMeta;
  /** A decimal's numeric precision and scale; undefined for every other type. */
  readonly digits: { readonly precision: number; readonly scale: number } | undefined;
  /** Marked for the matcher's index and the `like` filter (ADR 0099); never drawn, only asked for. */
  readonly searchable?: true;
}

export interface ColumnSpecOptions {
  readonly type?: ColumnType;
  readonly notNull?: boolean;
  /** Whether to draw rules for the type (default: half the time). */
  readonly ruled?: boolean;
  /** Whether a ruled text column takes an inline value list rather than length and pattern rules. */
  readonly listed?: boolean;
  readonly searchable?: true;
}

export const COLUMN_TYPES: readonly ColumnType[] = ['text', 'date', 'timestamp', 'decimal', 'integer'];

// Integer columns have no digits of their own; values stay well inside a 32-bit integer
const INTEGER_CEILING = 100000;

/** The largest whole number a column's type holds. */
const ceilingOf = (spec: Pick<ColumnSpec, 'digits'>) => (spec.digits === undefined ? INTEGER_CEILING : 10 ** (spec.digits.precision - spec.digits.scale) - 1);

// Bounds that leave a whole number strictly between them, inside the column's digits
function numberBounds(random: RandomSource, ceiling: number): ColumnRules {
  const low = random.int(0, 50);
  const high = random.int(low + 2, Math.min(ceiling, low + 200));
  return {
    ...(random.bool() ? { minValue: { value: String(low), exclusive: random.bool() } } : {}),
    ...(random.bool() ? { maxValue: { value: String(high), exclusive: random.bool() } } : {}),
  };
}

function textRules(names: Names, listed: boolean): ColumnRules {
  const { random } = names;
  if (listed) {return { oneOf: Array.from({ length: random.int(1, 4) }, () => fresh('value', names.word)) };}
  const minLength = random.bool() ? random.int(0, 3) : undefined;
  const maxLength = random.bool() ? (minLength ?? 1) + random.int(1, 12) : undefined;
  return {
    ...(minLength === undefined ? {} : { minLength }),
    ...(maxLength === undefined ? {} : { maxLength }),
    ...(random.bool() ? { trim: true } : {}),
    // A bracket class reads the same in PostgreSQL's POSIX `~` and in JavaScript
    ...(random.bool() ? { pattern: `^[a-${random.pick([...'mnopqrstuvwxyz'])}]*$` } : {}),
  };
}

function metaOf(names: Names, type: ColumnType): ColumnMeta {
  if (type === 'text' && names.random.bool()) {return { pii: 'possible' };}
  if (type === 'decimal' && names.random.bool()) {return { measure: { unit: 'currency', currency: names.random.word(3, 3).toUpperCase() } };}
  return {};
}

/** A column of a generated type, with rules that fit that type, as `column()` takes them. */
export function columnSpec(names: Names, options: ColumnSpecOptions = {}): ColumnSpec {
  const { random } = names;
  const type = options.type ?? random.pick(COLUMN_TYPES);
  const ruled = options.ruled ?? random.bool();
  const notNull = options.notNull ?? random.bool();
  const generated = names.column();
  const digits = type === 'decimal' ? { precision: random.int(6, 12), scale: random.int(0, 3) } : undefined;
  let rules: ColumnRules = {};
  if (ruled && type === 'text') {rules = textRules(names, options.listed ?? random.int(0, 3) === 0);}
  if (ruled && (type === 'decimal' || type === 'integer')) {rules = numberBounds(random, ceilingOf({ digits }));}
  return { ...generated, type, notNull, rules, meta: metaOf(names, type), digits, ...(options.searchable === true ? { searchable: true } : {}) };
}

/** One spec of each type, then `extra` more of any type: every table that takes columns gets each type at least once. */
export function columnSpecs(names: Names, extra = 2, options: Omit<ColumnSpecOptions, 'type'> = {}): ColumnSpec[] {
  return [...COLUMN_TYPES.map((type) => columnSpec(names, { ...options, type })), ...Array.from({ length: extra }, () => columnSpec(names, options))];
}

const BUILDERS: { readonly [Type in ColumnType]: (spec: ColumnSpec) => PgColumnBuilderBase } = {
  text: (spec) => (spec.notNull ? text(spec.name).notNull() : text(spec.name)),
  date: (spec) => (spec.notNull ? date(spec.name).notNull() : date(spec.name)),
  timestamp: (spec) => {
    const built = timestamp(spec.name, { withTimezone: true, mode: 'string' });
    return spec.notNull ? built.notNull() : built;
  },
  decimal: (spec) => {
    const built = numeric(spec.name, { precision: spec.digits?.precision ?? 12, scale: spec.digits?.scale ?? 2 });
    return spec.notNull ? built.notNull() : built;
  },
  integer: (spec) => (spec.notNull ? integer(spec.name).notNull() : integer(spec.name)),
};

/** The column builder for a spec, with its rules, meta and searchable mark recorded by `column()`. */
export function builderOf(spec: ColumnSpec): PgColumnBuilderBase {
  return column(BUILDERS[spec.type](spec), { rules: spec.rules, meta: spec.meta, ...(spec.searchable === true ? { searchable: true } : {}) });
}

/** The builders of several specs by key, as `table()`'s `columns` takes them. */
export function buildersOf(specs: readonly ColumnSpec[]): Record<string, PgColumnBuilderBase> {
  return Object.fromEntries(specs.map((spec) => [spec.key, builderOf(spec)]));
}

/** A table's built column by key: generated tables are typed by string keys, so a missing one throws here. */
export function columnOf(defined: PgTable, key: string): PgColumn {
  const found = getTableColumns(defined)[key];
  if (found === undefined) {throw new TypeError(`no column ${key}`);}
  return found;
}

/** The whole numbers a number column's bounds and digits leave, both included. */
export function wholeRange(spec: ColumnSpec): readonly [number, number] {
  const { minValue, maxValue } = spec.rules;
  const low = minValue === undefined ? 0 : Number(minValue.value) + (minValue.exclusive ? 1 : 0);
  const high = maxValue === undefined ? Math.min(ceilingOf(spec), low + 1000) : Number(maxValue.value) - (maxValue.exclusive ? 1 : 0);
  return [low, high];
}

/** The lengths a text column's rules leave, both included; never zero, since a value of no text says nothing. */
export function lengthRange(spec: ColumnSpec): readonly [number, number] {
  const low = Math.max(1, spec.rules.minLength ?? 1);
  return [low, spec.rules.maxLength ?? low + 8];
}

// Within every generated pattern's class, which ends at m or later
const SAFE_LETTERS = [...'abcdefghijklm'];

/**
 * A value the column's type and rules accept, made from the spec, never from the code under test: a listed value,
 * letters of an allowed length, a whole number inside the bounds, or a date. `past` keeps a date before today, for a
 * `maxDate` rule.
 */
export function validValue(spec: ColumnSpec, random: RandomSource, options: { readonly past?: boolean } = {}): string | number {
  const { oneOf } = spec.rules;
  if (oneOf !== undefined) {return random.pick(oneOf);}
  if (spec.type === 'text') {
    const [low, high] = lengthRange(spec);
    return Array.from({ length: random.int(low, high) }, () => random.pick(SAFE_LETTERS)).join('');
  }
  if (spec.type === 'date') {return options.past === true ? `${random.int(2000, 2020)}-0${random.int(1, 9)}-1${random.int(0, 9)}` : random.date();}
  if (spec.type === 'timestamp') {return random.timestamp();}
  const [low, high] = wholeRange(spec);
  const whole = random.int(low, high);
  return spec.type === 'integer' ? whole : String(whole);
}

/** Valid values for every spec, by key. */
export function validValues(specs: readonly ColumnSpec[], random: RandomSource, options: { readonly past?: boolean } = {}): Record<string, string | number> {
  return Object.fromEntries(specs.map((spec) => [spec.key, validValue(spec, random, options)]));
}
