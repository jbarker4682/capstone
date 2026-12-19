/**
 * The chat API's `fetch`: every call sends the session cookie (`credentials: 'same-origin'`, over any the caller
 * set), and a `401` tells the host the session ended, so it signs out (spec 014 contracts/auth-and-api.md section 2).
 * The response still goes back to the caller, which shows its own plain-words failure.
 */
export function sessionFetch(send: typeof fetch, onUnauthorized: () => void): typeof fetch {
  return async (input, init) => {
    const response = await send(input, { ...init, credentials: 'same-origin' });
    if (response.status === 401) {onUnauthorized();}
    return response;
  };
}
