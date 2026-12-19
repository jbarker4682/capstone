/** A double-quoted SQL identifier, for names DDL cannot take as parameters. */
export function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * A single-quoted SQL string literal, for values DDL cannot take as parameters (a role's password). Only `'` needs
 * doubling: callers run it with `standard_conforming_strings` on, so a backslash is an ordinary character
 * (critique R4-C16).
 */
export function quoteLiteral(value: string): string {
  if (value.includes('\0')) {throw new TypeError('a SQL literal cannot hold a NUL character');}
  return `'${value.replaceAll("'", "''")}'`;
}
