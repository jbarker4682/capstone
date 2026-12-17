/** A parameter that could not be read. The message names the parameter, never its value. */
export class ParameterError extends Error {
  /**
   * The name the caller asked for.
   * @example 'MODEL_CALLS_PER_DAY'
   */
  readonly parameterName: string;

  constructor(parameterName: string, reason: string, options?: ErrorOptions) {
    super(`parameter ${parameterName} ${reason}`, options);
    this.name = 'ParameterError';
    this.parameterName = parameterName;
  }
}
