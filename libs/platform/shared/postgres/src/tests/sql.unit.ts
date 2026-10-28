import { isSqlStatement, json, sql, toJsonParameter } from '../sql.ts';

describe('sql', () => {
  it('turns each value into a numbered placeholder', () => {
    const statement = sql`SELECT * FROM t WHERE a = ${1} AND b = ${'two'}`;
    expect(statement.text).toBe('SELECT * FROM t WHERE a = $1 AND b = $2');
  });

  it('keeps the values in order', () => {
    expect(sql`INSERT INTO t VALUES (${'a'}, ${2}, ${null})`.values).toEqual(['a', 2, null]);
  });

  it('keeps an injection attempt as a value, not SQL text', () => {
    const name = "'; DROP TABLE x; --";
    const statement = sql`SELECT * FROM t WHERE name = ${name}`;
    expect(statement.text).toBe('SELECT * FROM t WHERE name = $1');
    expect(statement.values).toEqual([name]);
  });

  it('rejects undefined values', () => {
    expect(() => sql`SELECT ${undefined}`).toThrow(TypeError);
  });

  it('is recognised by isSqlStatement', () => {
    expect(isSqlStatement(sql`SELECT 1`)).toBe(true);
  });

  it('rejects a plain object that looks like a statement', () => {
    expect(isSqlStatement({ text: 'SELECT 1', values: [] })).toBe(false);
  });
});

describe('json', () => {
  it('sends objects and arrays as JSON text', () => {
    expect(toJsonParameter(json({ kind: 'a', tags: [1, 2] }))).toBe('{"kind":"a","tags":[1,2]}');
    expect(toJsonParameter(json([1, 2]))).toBe('[1,2]');
  });

  it('serializes when called, so later changes are not stored', () => {
    const value = { kind: 'a' };
    const marked = json(value);
    value.kind = 'b';
    expect(toJsonParameter(marked)).toBe('{"kind":"a"}');
  });

  it('keeps dates, through their own JSON form', () => {
    expect(toJsonParameter(json({ at: new Date(0) }))).toBe('{"at":"1970-01-01T00:00:00.000Z"}');
  });

  it('leaves other parameters unchanged', () => {
    expect(toJsonParameter('text')).toBe('text');
  });

  const cyclic: Record<string, unknown> = {};
  cyclic['self'] = cyclic;

  it.each([
    ['undefined', undefined],
    ['nested undefined', { a: undefined }],
    ['a function', { a: () => 1 }],
    ['a symbol', [Symbol('s')]],
    ['NaN', { a: Number.NaN }],
    ['Infinity', [Number.POSITIVE_INFINITY]],
    ['a bigint', { a: 1n }],
    ['a cycle', cyclic],
  ])('rejects %s', (_label, value) => {
    expect(() => json(value)).toThrow(TypeError);
  });
});
