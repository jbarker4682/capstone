// The seat's whole environment: HOME (for the login) and PATH, so an ANTHROPIC_API_KEY can never move it to paid API
// billing. Preflight runs claude --version with the same one, so it finds the claude the seat will run. A startup
// failure then ends in a result event that names its reason (env-vars.md L399), and a refusal is reported as one
// instead of being answered by another model (env-vars.md L270; owner decision D6).
export function claudeEnv(parent: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    CLAUDE_CODE_STARTUP_FAILURE_RESULTS: '1',
    CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK: '1',
  };
  for (const name of ['HOME', 'PATH']) {
    const value = parent[name];
    if (value !== undefined) {env[name] = value;}
  }
  return env;
}
