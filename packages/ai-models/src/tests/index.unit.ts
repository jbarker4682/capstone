import * as entry from '../index.ts';
import type { LanguageModel } from '../index.ts';

// Every value the entry point exports is a model, so the rules below cover whichever models the package holds
const MODELS: readonly LanguageModel[] = Object.values(entry);

describe('@jrb-capstone/ai-models', () => {
  it('exports models', () => {
    expect(MODELS.length).toBeGreaterThan(0);
  });

  it('names each model once', () => {
    const names = MODELS.map((model) => model.name);
    expect(names.every((name) => name.trim() !== '')).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it('lists each effort level at most once, and never an empty list', () => {
    const lists = MODELS.flatMap(({ efforts }) => (efforts === undefined ? [] : [efforts]));
    expect(lists.every((efforts) => efforts.length > 0)).toBe(true);
    expect(lists.every((efforts) => new Set(efforts).size === efforts.length)).toBe(true);
  });
});
