import { isRecord } from '../../functions/is-record.ts';

type Schema = Readonly<Record<string, unknown>>;

function isSchema(value: unknown): value is Schema {
  return isRecord(value);
}

function numberProblem(value: unknown, schema: Schema, path: string, integer: boolean): string | undefined {
  if (typeof value !== 'number' || (integer && !Number.isInteger(value))) {return `${path} is not ${integer ? 'an integer' : 'a number'}`;}
  const minimum = schema['minimum'];
  const maximum = schema['maximum'];
  if (typeof minimum === 'number' && value < minimum) {return `${path} is below ${minimum}`;}
  if (typeof maximum === 'number' && value > maximum) {return `${path} is above ${maximum}`;}
  return undefined;
}

function objectProblem(value: unknown, schema: Schema, path: string): string | undefined {
  if (!isRecord(value)) {return `${path} is not an object`;}
  const properties = isRecord(schema['properties']) ? schema['properties'] : {};
  const required = Array.isArray(schema['required']) ? schema['required'] : [];
  const missing = required.find((name) => typeof name === 'string' && !(name in value));
  if (typeof missing === 'string') {return `${path}.${missing} is missing`;}
  if (schema['additionalProperties'] === false) {
    const extra = Object.keys(value).find((name) => !(name in properties));
    if (extra !== undefined) {return `${path}.${extra} is not allowed`;}
  }
  for (const [name, inner] of Object.entries(properties)) {
    if (!(name in value) || !isSchema(inner)) {continue;}
    const problem = schemaProblem(value[name], inner, `${path}.${name}`);
    if (problem !== undefined) {return problem;}
  }
  return undefined;
}

function arrayProblem(value: unknown, schema: Schema, path: string): string | undefined {
  if (!Array.isArray(value)) {return `${path} is not a list`;}
  const items = schema['items'];
  if (!isSchema(items)) {return undefined;}
  for (const [index, item] of value.entries()) {
    const problem = schemaProblem(item, items, `${path}[${index}]`);
    if (problem !== undefined) {return problem;}
  }
  return undefined;
}

// The first way `value` breaks `schema`, for the subset of JSON Schema this tool writes (type, enum, required,
// additionalProperties false, minimum, maximum, items, anyOf); undefined when it matches.
export function schemaProblem(value: unknown, schema: Schema, path: string): string | undefined {
  const anyOf = schema['anyOf'];
  if (Array.isArray(anyOf)) {
    return anyOf.some((option) => isSchema(option) && schemaProblem(value, option, path) === undefined) ? undefined : `${path} matches none of its allowed shapes`;
  }
  const allowed = schema['enum'];
  if (Array.isArray(allowed) && !allowed.includes(value)) {return `${path} is not one of ${allowed.join(', ')}`;}
  switch (schema['type']) {
    case 'null':
      return value === null ? undefined : `${path} is not null`;
    case 'string':
      return typeof value === 'string' ? undefined : `${path} is not a string`;
    case 'integer':
      return numberProblem(value, schema, path, true);
    case 'number':
      return numberProblem(value, schema, path, false);
    case 'array':
      return arrayProblem(value, schema, path);
    case 'object':
      return objectProblem(value, schema, path);
    default:
      return undefined;
  }
}
