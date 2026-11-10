// Well-formed settings nothing listens on: in spec 011 the service connects to neither the database nor the model at
// start, and no route uses them yet. Spec 012 replaces them with with-postgres and fake-ollama once routes do.
export const SERVICE_SETTINGS: Readonly<Record<string, string>> = {
  DATABASE_URL: 'postgres://e2e@127.0.0.1:1/e2e',
  OLLAMA_HOST: 'http://127.0.0.1:1',
};
