import { BROWSER_SPAN_ATTRIBUTES } from 'runtime-agnostic-shared-telemetry-contracts';
import { allowedAttributes } from '../allowed-attributes.ts';

describe('allowedAttributes', () => {
  it('keeps every allowlisted key with a string, number or boolean value', () => {
    const input = Object.fromEntries(BROWSER_SPAN_ATTRIBUTES.map((key, index) => [key, index % 2 === 0 ? `v${index}` : index]));
    expect(allowedAttributes(input)).toEqual(input);
  });

  it('drops keys outside the allowlist and values that are not plain scalars', () => {
    const [allowed] = BROWSER_SPAN_ATTRIBUTES;
    const prompt = 'show my secret expenses';
    const kept = allowedAttributes({ 'chat.prompt': prompt, 'http.request.body': prompt, [allowed]: { text: prompt } });
    expect(kept).toEqual({});
    expect(allowedAttributes({ [allowed]: Number.NaN })).toEqual({});
  });
});
