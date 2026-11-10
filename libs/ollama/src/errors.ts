// The ollama client's own errors stay inside this library; callers see only these (spec 012 contracts/ollama-lib.md)

/** An invalid client setting, found before any request is made. */
export class ModelConfigError extends Error {
  override readonly name = 'ModelConfigError';
  readonly setting: string;

  constructor(message: string, setting: string) {
    super(message);
    this.setting = setting;
  }
}

/** The model server could not be reached (connection refused, DNS failure). */
export class ModelUnavailableError extends Error {
  override readonly name = 'ModelUnavailableError';
}

/** The model server answered with a non-2xx status, or with a body that has no `message.content`. */
export class ModelResponseError extends Error {
  override readonly name = 'ModelResponseError';
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** The reply took longer than `timeoutMs`, or the caller's signal aborted the request. */
export class ModelTimeoutError extends Error {
  override readonly name = 'ModelTimeoutError';
}
