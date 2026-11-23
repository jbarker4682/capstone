// The vendors' CLI and HTTP replies have no published types here, so their shapes are checked at run time

export type JsonObject = Readonly<Record<string, unknown>>;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The text parsed as a JSON object, or undefined when it is not one */
export function jsonObject(text: string): JsonObject | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** The field when it is an object */
export function objectField(value: JsonObject, key: string): JsonObject | undefined {
  const field = value[key];
  return isObject(field) ? field : undefined;
}

/** The field when it is a string */
export function stringField(value: JsonObject, key: string): string | undefined {
  const field = value[key];
  return typeof field === 'string' ? field : undefined;
}

/** The field's objects when it is an array; other items are skipped */
export function objectsField(value: JsonObject, key: string): JsonObject[] {
  const field = value[key];
  return Array.isArray(field) ? field.filter(isObject) : [];
}
