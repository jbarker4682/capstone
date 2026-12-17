// The settings reader every service and adapter shares (core plumbing, AGENTS.md 0.0): each setting names one
// environment variable, its default, how to parse it, and what a valid value looks like for the error message.

// The one interface live settings are read through (ADR 0094), beside the secret source (ADR 0089): the process
// environment locally and in tests, Parameter Store on AWS. Consumers name a setting; they never know the store.

/** The variables a process starts with, by name; an unset one is `undefined`. */
export type Env = Readonly<Record<string, string | undefined>>;

/** One environment variable: its name, how to parse it, what a valid value looks like, and its default. */
export interface Setting<T> {
  /**
   * What a valid value looks like, for the error message.
   * @example 'an http: or https: URL'
   */
  readonly expected: string;

  /**
   * The environment variable's name.
   * @example 'OLLAMA_HOST'
   */
  readonly name: string;

  /**
   * The value, or undefined when the raw text is invalid.
   * @example (raw) => urlWith(raw, ['http:', 'https:'])
   */
  readonly parse: (raw: string) => T | undefined;

  /**
   * Used when the variable is unset; a setting without one is required.
   * @example 120_000
   */
  readonly default?: T;

  /**
   * The raw value never appears in a message (a URL may carry a password by mistake).
   * @example true
   */
  readonly hideValue?: boolean;
}

/** A setting's parsed value, or the message saying why it is missing or invalid. */
export type SettingResult<T> = { value: T } | { error: string };

/** Reads settings by name at run time, so a new value takes effect without a restart or a deploy. */
export interface ParameterSource {
  /**
   * The setting's raw text, or `undefined` when it is unset; refuses with `ParameterError` when it cannot be read.
   * @example await source.get('MODEL_CALLS_PER_DAY')
   */
  get(name: string): Promise<string | undefined>;
}

type ParameterSourceResult = { readonly source: ParameterSource } | { readonly errors: string[] };

/** One option of a parameter-source registry: it checks its own settings, then makes the source. */
export interface ParameterSourceAdapter {
  /**
   * The source, or every one of its settings errors at once.
   * @example adapter.create(process.env)
   */
  create(env: Env): ParameterSourceResult;
}
