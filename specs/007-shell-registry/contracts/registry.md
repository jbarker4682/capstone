# Contract: registry document

Shape and validation: see data-model "Registry document". Served as `registry.json` (JSON,
`application/json`, CORS allowed, short cache, e.g. `max-age=60`); the host's registry URL is set
in the host's page template at publish time (`<meta name="mfe-registry" content="…">`).

Releasing a micro-frontend = publish its version folder + change its entry `location`. Rolling
back = point `location` at the previous folder. Neither rebuilds the host or other micro-frontends.

Validation messages (`federation-core` `parseRegistry`), prefix `registry: `:

| Problem | Message |
|---|---|
| not JSON / wrong top-level shape | `registry: expected { version: 1, entries: [...] }` |
| duplicate id | `registry: duplicate id '<id>'` |
| bad path | `registry: entry '<id>': path '<path>' must look like /capstone/<segment>` |
| overlap | `registry: entries '<a>' and '<b>' own overlapping paths` |
| bad location | `registry: entry '<id>': location must be a URL ending in '/'` |
| missing/unknown field | `registry: entry '<id>': <field> is required` / `unknown field '<field>'` |
