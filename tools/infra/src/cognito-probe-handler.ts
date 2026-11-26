/**
 * The in-subnet probe's code (spec 014 T008a), inline like the stack's CloudFront Function: for each target in
 * `PROBE_TARGETS` (a JSON list of `{ method, url }` the stack writes), the addresses DNS gave for its host, then the
 * HTTP status or the error code, and the time taken. Any status proves the path answers, so it never throws: a failed
 * lookup or request is a line in the result, not an error.
 */
export const COGNITO_PROBE_HANDLER = `const dns = require('node:dns').promises;
const failure = (error) => (error && error.cause && error.cause.code) || (error && error.code) || (error && error.name) || String(error);
const probe = async ({ method, url }) => {
  const started = Date.now();
  const result = { method, url, addresses: [] };
  try {
    result.addresses = (await dns.lookup(new URL(url).hostname, { all: true })).map((found) => found.address);
    const response = await fetch(url, { method, signal: AbortSignal.timeout(5000) });
    result.status = response.status;
  } catch (error) {
    result.error = failure(error);
  }
  result.ms = Date.now() - started;
  return result;
};
exports.handler = async () => {
  let targets;
  try {
    targets = JSON.parse(process.env.PROBE_TARGETS);
  } catch (error) {
    return [{ error: 'PROBE_TARGETS is not a JSON list: ' + failure(error) }];
  }
  return Promise.all(targets.map(probe));
};`;
