/** A secret that is missing or could not be read. The message names the secret, never its value. */
export class SecretError extends Error {
  /** The name the caller asked for. */
  readonly secretName: string;

  constructor(secretName: string, reason: string, options?: ErrorOptions) {
    super(`secret ${secretName} ${reason}`, options);
    this.name = 'SecretError';
    this.secretName = secretName;
  }
}
