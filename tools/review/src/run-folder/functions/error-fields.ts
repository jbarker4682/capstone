// Everything Node puts on an error that says where it failed: ECONNRESET, ENOTFOUND, the syscall, the address.
// What errorFields keeps of a thrown error: Node's network errors carry code, errno, syscall, address and port.
type ErrorFields = { readonly message: string; readonly name?: string; readonly code?: string; readonly errno?: number; readonly syscall?: string; readonly address?: string; readonly port?: number };

export function errorFields(error: unknown): ErrorFields {
  if (!(error instanceof Error)) {return { message: String(error) };}
  const text = (key: string): string | undefined => {
    const value: unknown = Reflect.get(error, key);
    return typeof value === 'string' ? value : undefined;
  };
  const count = (key: string): number | undefined => {
    const value: unknown = Reflect.get(error, key);
    return typeof value === 'number' ? value : undefined;
  };
  const code = text('code');
  const errno = count('errno');
  const syscall = text('syscall');
  const address = text('address');
  const port = count('port');
  return {
    name: error.name,
    message: error.message,
    ...(code === undefined ? {} : { code }),
    ...(errno === undefined ? {} : { errno }),
    ...(syscall === undefined ? {} : { syscall }),
    ...(address === undefined ? {} : { address }),
    ...(port === undefined ? {} : { port }),
  };
}
