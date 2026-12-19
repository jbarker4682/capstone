/** Replaces the URL's password, raw and percent-encoded, with `***` (FR-009). */
export function redact(text: string, url: string): string {
  let encoded: string;
  try {
    encoded = new URL(url).password;
  } catch {
    return text;
  }
  if (encoded === '') {return text;}
  const forms = new Set([encoded, decodeURIComponent(encoded)]);
  let result = text;
  for (const form of forms) {result = result.replaceAll(form, '***');}
  return result;
}
