# Contracts: Auth, Host Session, Chat API, Data-MCP, and CLIs (Spec 014)

## Terms

- **PKCE, BFF, OAC, JWKS, `AuthStrategy`, role-access registry, `AUDIT_READER`, `audit_rdr_lgn`, `FIN_READER`:** see [research.md](../research.md#terms).

## 1. `registry.json` Public Auth Config (`libs/federation/core`)

`Registry` gains an optional `auth`, whose `kind` picks the host's sign-in option and whose `settings` that option owns and checks at run time. `libs/federation/core` holds only this generic shape:

```ts
export interface RegistryAuth {
  kind: string;      // a key of the host's sign-in registry, e.g. 'cognito' or 'none'
  settings: unknown; // parsed and checked by the chosen option
}
```

- No `auth`: the host's composition module uses its default option, `none` (local and e2e registries, except the auth e2e suite, which names `cognito` with a local stub).
- `cognito` (`apps/web/ui/host/app/src/sign-in/cognito/`): `settings` is `{ domain, clientId, redirectUri, logoutUri }`. `domain` is an origin, for example `https://capstone-demo-users.auth.us-east-1.amazoncognito.com`; `redirectUri` and `logoutUri` are both `${CloudFrontUrl}/capstone`, where `CloudFrontUrl` is `https://<distributionDomainName>` with no path or trailing slash.
- `CapstoneDemoStack` outputs this value as one JSON output, `HostAuth`, from the same key constant as the chat Lambda's `AUTH_MODE`; `tools-deploy release-s3` copies it into `registry.json` unread.

## 2. Host Sign-In Options, PKCE, BFF Session, & Cookie Contract (`apps/web/ui/host/app` & `libs/web/pages/chat`)

Generic host code (`Frame`, the gating in `main.tsx`) calls the host sign-in interface: check the session, sign in, sign out, recover from a `401`. The `none` option renders the ungated workspace as today and signs nothing in or out. The rest of this section is the `cognito` option.

- **Session check & gating:** The `cognito` option completes any `?code=&state=` or `?error=` callback first, then calls `GET /api/chat/me` (`credentials: 'same-origin'`).
  - `401`: Do **not** mount the chat micro-frontend; render only the Sign-in prompt (with a **Sign in** button and a short note explaining the 5-attempt lockout, owner-provided passwords, and disabled self-service reset).
  - `503`: Render a non-crashing retryable unavailable notice without clearing the session.
  - Mid-session `401` from `libs/web/pages/chat`: `chat` page notifies `host` via `onUnauthorized` mount prop / `capstone:unauthorized` event; `host` signs out as below (awaiting `DELETE /api/chat/session`, then Cognito `/logout`), which returns to the Sign-in prompt.
- **Sign-in flow:** Host generates PKCE `code_verifier` / `code_challenge` (`S256`) and `state`, stores them in `sessionStorage`, and navigates to `{domain}/oauth2/authorize?response_type=code&client_id={clientId}&redirect_uri={redirectUri}&scope=openid&code_challenge_method=S256&code_challenge={challenge}&state={state}`.
- **Callback & BFF exchange (Option 2b only):**
  - Host strips `?code`/`?state`/`?error` immediately via `history.replaceState` before any further request. On `?error=` or `state` mismatch, clear `sessionStorage` PKCE keys and show an accessible error on the Sign-in prompt.
  - Otherwise, host sends `POST /api/chat/session` (`{ code, codeVerifier, redirectUri }`, `credentials: 'same-origin'`, and `x-amz-content-sha256` set to the SHA-256 of the body, which CloudFront OAC requires for a `POST` to a Lambda function URL). `chat` checks `Origin` and that `redirectUri` equals `COGNITO_REDIRECT_URI` (#268), exchanges the code with Cognito `/oauth2/token`, verifies the access token and that it maps to an active person, and sets `Set-Cookie: capstone_demo_session=<access_token>; HttpOnly; SameSite=Strict; Path=/api/chat; Max-Age=<expires_in from Cognito's token response>` (plus `; Secure` unless composed for a local HTTP test server). The browser never sends or holds a token. A failed `POST /api/chat/session` shows an accessible error on the Sign-in prompt and never raises `capstone:unauthorized`.
- **Header identity & sign-out:** `Frame` displays `{firstName} {lastName} ({login}) · {title}` from `GET /api/chat/me` and a **Sign out** button. Every sign-out path (the button and the mid-session `401` recovery) awaits `DELETE /api/chat/session` (clears the `HttpOnly` cookie), then navigates to `{domain}/logout?client_id={clientId}&logout_uri={logoutUri}`, so the next Sign in shows the credential form.

## 3. Chat HTTP API (`apps/platform/chat/app` & `libs/runtime-agnostic/chat/contracts`)

- **`AUTH_MODE` selects an `AuthStrategy`:** `cli.ts` registers the options `cognito` and `local`. `AUTH_MODE` is required and must be a registry key, or the server refuses to start; it also refuses when `COGNITO_ISSUER` is set. Never fail server init on Cognito availability, so `GET /health` and `POST /traces` always stay up. Generic server code never reads `AUTH_MODE` or names an option.
  - `cognito`: Verifies the `capstone_demo_session` cookie only (an `Authorization` header is ignored: CloudFront OAC overwrites it, #268) with `aws-jwt-verify` (`token_use: 'access'`, `client_id`, `openid` scope; key source and issuer injected, with `COGNITO_JWKS_JSON` an optional preload of the real pool's keys), then resolves `username` via `fin_rdr_lgn` requiring `users.deleted_at IS NULL AND user_profiles.deleted_at IS NULL AND users.kind = 'person'` and `user_profiles.role_id` a key of fin's role-access registry. Missing Cognito config, an unreachable key set or an unreachable token endpoint returns `503 { error: 'unavailable' }`; token/identity errors return `401 { error: 'unauthorized' }`. Never logs `Cookie` or `Authorization` headers.
  - `local`: Uses `OWNER_ID` (default `local.developer`) resolved against `iam.user_profiles` under the same active-person rule, with that profile's role (by default `GET /me` returns `local.developer` and `role: 'member'`), never contacting Cognito; its `/session` handlers answer `404`.
- **Cache headers:** Authenticated responses include `Cache-Control: private, no-store`.
- **Public routes:** `GET /health`, `POST /traces`
- **Session routes (no prior session needed; `Cache-Control: no-store`; `204` on success):**
  - `POST /session`: checks its inputs (`Origin`, `redirectUri`), then sets the cookie as in section 2, only for an active person. A failed exchange or check returns `401 { error: 'unauthorized' }`; an unreachable token endpoint or key set returns `503 { error: 'unavailable' }`.
  - `DELETE /session`: always clears the cookie, whatever its state, with the same `Path=/api/chat; HttpOnly; SameSite=Strict` attributes and `Max-Age=0`.
  - Every outcome is logged with `traceId`, the resolved login (never the token) and the reason.
- **Protected routes (deny by default: every route not listed above, #268):** `GET /me`, `GET /conversations`, `GET /conversations/:id`, `POST /turns`, `POST /turns/:id/refresh`, `POST /actions`, `GET /datasets/:historySource/rows/:ref/history`
- **`GET /me` (`200`):** `{ "userId": "...", "login": "avery.collins", "firstName": "Avery", "lastName": "Collins", "role": "member", "title": "CEO" }` (`role` is a role-access registry key)
- **Error codes in `errorBody.error`:**
  - `unauthorized` (`401`): Missing, expired, malformed, wrong-purpose, wrong-scope, or inactive/unmapped token. Logged with `traceId`, route, and reason.
  - `forbidden` (`403`): a role without finance writes (the `auditor`) attempting a finance write (`POST /actions`). Logged with `traceId`, route, `userId`, and reason. (In `turnsRoute`, finance write tool/action proposals return an `isError: true` read-only refusal, whose text is an i18n key, and show no action card, so the Auditor's chat turn completes.)
  - `unavailable` (`503`): Missing Cognito configuration, a key-set fetch failure, or an unreachable token endpoint in `cognito` mode. Logged with `traceId`, route, and reason.

## 4. Chat ↔ `data-mcp` Signed Internal Context (`libs/platform/shared/iam-data` & `apps/platform/data-mcp/app`)

- `x-capstone-context` payload requires `role` (text, a key of fin's role-access registry) alongside `userId`, covered by HMAC-SHA256. `chat` builds it solely from server-resolved `{ userId, role }`, never from model/client args.
- `data-mcp` verifies HMAC first, looks `role` up in fin's role-access registry and rejects a missing or unknown role (`system` is not a key) with `403` (logged with `traceId`) before pool selection, then uses the pool of the role's finance read group (`audit_rdr_lgn` for `AUDIT_READER`, `fin_rdr_lgn` for `FIN_READER`), with no branch on a role name, and ignores any `userId`/`role` in tool arguments.

## 5. Operator & Migration CLIs

- **`tools-infra:provision-demo-users` (owner-only):** Creates/confirms `avery.collins`, `jordan.patel`, and `riley.morgan` (`Username` = `login`) with policy-compliant generated passwords printed once to stdout. Idempotent on rerun (skips existing users unless `--rotate` is passed).
- **`db-migrate` (`seed` / `reset`):**
  - `seed`: Idempotently seeds distinct sample expenses for `local.developer`, `avery.collins`, and `jordan.patel` (inserting only when a persona has zero live `0.0.0-sample` rows; `riley.morgan` has 0 rows), writing change rows in the same transaction.
  - `reset [--persona <login>]`: Validates `<login>` against `{ local.developer, avery.collins, jordan.patel, riley.morgan }` (failing on unknown; `riley.morgan` resets to 0 rows; omitted `--persona` resets `avery.collins` and `jordan.patel` only), soft-deleting every live expense the persona owns (sample or not) and inserting fresh samples owned by the persona's UUID, with change rows, in one transaction per persona.
