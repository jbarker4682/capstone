export function metaJson(meta: Record<string, unknown>): string {
  return `${JSON.stringify(meta, null, 2)}\n`;
}
