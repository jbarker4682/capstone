# Demo sign-in

A plain-words primer on how the demo signs people in with Amazon Cognito, how a sign-in reaches the data, which
steps happen once and which on every deploy, and where to see each part in the AWS console. Decisions:
[ADR 0091](../adr/0091-demo-domain-and-cognito-sign-in.md) (domain and Cognito sign-in),
[ADR 0090](../adr/0090-roles-declared-in-the-schema-dsl.md) (roles declared in the schema DSL),
[ADR 0089](../adr/0089-secrets-off-the-file-system.md) (secrets off the file system). The exact stack settings and the
owner's live check are in tools-infra's [Demo sign-in](../../tools/infra/README.md#demo-sign-in) and
[Owner check before Phase 3 (T008a)](../../tools/infra/README.md#owner-check-before-phase-3-t008a).

## Terms

- **Authentication, authorization; authorization code flow; public client; scope (OAuth); session cookie,
  `HttpOnly`; redirect URI; PKCE; host sign-in option; Sign-in prompt; sign-in return; redirect loop guard; `HostAuth`; registry (`registry.json`):** see
  [docs/glossary.md](../glossary.md).
- **Cognito, user pool, app client, client id, prefix domain, managed login; Managed Login v2; branding style;
  choice-based sign-in; feature plan; pre-token-generation trigger; self-service scope; account recovery;
  user-existence errors; ID, access and refresh tokens; claim:** see [docs/glossary.md](../glossary.md).
- **JWT, JWKS; signed internal context; HMAC; role (`iam.roles`); role key; role access; schema DSL; group role,
  login; tenant login; RLS (row-level security); persona; go-live; install, recreate; seed and reset; migration
  job; daily model-call cap:** see [docs/glossary.md](../glossary.md).
- **Route 53, hosted zone; registrar, name servers; ACM, DNS validation; alias record; AAAA record; alternate domain
  name; SNI; CloudFront; Lambda; RDS; AWS Secrets Manager; CloudFormation, stack outputs; CDK; CloudWatch, alarm;
  OIDC; deploy workflow (`deploy.yml`); smoke test:** see [docs/glossary.md](../glossary.md).
- **Primer:** an explainer for someone new to the subject.
- **AWS console (AWS Management Console):** AWS's web pages for looking at and changing an account's resources.
- **Phase 3, Phase 4:** spec 014's implementation steps: Phase 3 builds the chat server's sign-in session,
  Phase 4 the host page's sign-in.
- **T008a:** spec 014's task for the owner's live check of the sign-in setup, run from the owner's own terminal.
- **Probe function:** `capstone-demo-cognito-probe`, a small Lambda in the chat function's subnets that reports
  whether those subnets can reach Cognito's token endpoint, its JWKS and Secrets Manager.
- **Hash:** a one-way fingerprint of a value; it can be checked against the value but not turned back into it.
- **Lockout:** Cognito refusing a user's sign-in for a while after repeated wrong passwords.
- **Drift:** a difference between a live resource and the template CloudFormation last deployed for it.
- **Mermaid Chart:** the hosted editor where a copy of each diagram is kept.

## 1. Authentication versus authorization

Two questions, answered by two different systems:

- **Authentication: who are you?** Cognito answers it. A visitor types a username and password on Cognito's sign-in
  page, and Cognito hands back signed tokens that say who signed in.
- **Authorization: what may you do?** Our own code and database answer it. The signed-in username is looked up in our
  `iam` tables, which give the person's role (`member`, `auditor`). Each domain declares what each role may do in its
  schema DSL ([ADR 0090](../adr/0090-roles-declared-in-the-schema-dsl.md)), and PostgreSQL enforces it with grants on
  group roles and row-level security ([ADR 0038](../adr/0038-roles-and-row-level-security.md)).

Cognito never knows about expenses or roles. It only proves who someone is.

## 2. The user pool

The user pool, `capstone-demo-users`, is AWS's managed user directory: it holds the users who can sign in and issues
their tokens. It holds three demo users, the personas:

| Cognito username | Title | Role |
|---|---|---|
| `avery.collins` | CEO | `member` |
| `jordan.patel` | Business Manager | `member` |
| `riley.morgan` | Auditor | `auditor` |

Each Cognito username is the same text as the person's `login` in `iam.user_profiles`, which is how a sign-in is
matched to our data (section 9). AWS stores the passwords hashed; no password is ever in our code, a setting, a
template or a file ([ADR 0089](../adr/0089-secrets-off-the-file-system.md)). The owner creates the personas with
`provision-demo-users`, which prints each password once for the owner's password manager.

The pool is locked down, so a visitor can do nothing but sign in:

| Setting | Value | What it prevents |
|---|---|---|
| Self sign-up | off (only an administrator creates users) | strangers making their own accounts |
| Account recovery | `admin_only` | a "forgot password" flow anyone could start |
| First sign-in factor | password only | other sign-in methods appearing on the page |
| User-existence errors | hidden (on the app client) | learning which usernames exist from the error message |

The pool's feature plan is Essentials, which the pre-token trigger (section 7) needs.

## 3. The app client

The app client, `capstone-demo-web-client`, is our app's registration in the pool: it says how our app may sign
people in.

- **Allowed flows:** `ALLOW_USER_AUTH` (choice-based sign-in, which with password as the only factor shows a password
  form) and `ALLOW_REFRESH_TOKEN_AUTH` (getting new tokens later).
- **Callback and logout URL:** exactly `https://<demo-domain>/capstone`, for both. Cognito sends the browser
  back only to an address registered here, character for character, so a sign-in can never be redirected to an
  attacker's site.
- **Scope:** `openid` only.
- **Token lifetime:** access and ID tokens last 60 minutes; refresh tokens keep Cognito's 30 days.
- **Public client:** no client secret, since a browser could not keep one. PKCE (section 5) protects the sign-in
  instead.

## 4. Managed Login

Managed Login is the sign-in page AWS hosts for the pool, here version 2 on Cognito's prefix domain
`capstone-demo-users`: `https://capstone-demo-users.auth.us-east-1.amazoncognito.com`. The page uses Cognito's own
look (a branding style for the web client).

Our code never sees or handles a password. AWS checks it against the stored hash, and after five wrong passwords in a
row it locks the user out for a moment, doubling the wait with each further failure up to about 15 minutes
([AWS: lockout behavior](https://docs.aws.amazon.com/cognito/latest/developerguide/authentication-flow-things-to-know.html)).

## 5. The authorization code flow with PKCE

How a visitor gets signed in. The server-side exchange is the spec's Option 2b; Phase 3 builds the chat server's
part ([spec 014's sign-in contract](../../specs/014-demo-login/contracts/auth-and-api.md)).

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/d95bb160-e7b9-4c23-a142-af7c15668f55/version/v0.1/edit)

```mermaid
---
title: "[Cloud - Identity] Sign-in with the code flow and PKCE · spec-014"
---
sequenceDiagram
  autonumber
  actor V as Visitor
  participant H as Host page (browser)
  participant ML as Managed Login<br/>capstone-demo-users prefix domain
  participant T as Pre-token trigger
  participant C as Chat server<br/>/api/chat/session (Phase 3)
  participant J as Pool JWKS<br/>cognito-idp public keys
  V->>H: Open <demo-domain>/capstone
  H->>C: GET /api/chat/me
  C-->>H: 401, no session: nothing is shown
  Note over H: random code verifier and state,<br/>kept in sessionStorage.<br/>code challenge = SHA-256 of the verifier
  H->>ML: GET /oauth2/authorize<br/>client_id, redirect_uri, scope=openid,<br/>code_challenge, state
  ML-->>V: Sign-in page, password only
  V->>ML: Username and password
  Note over ML: AWS checks the hashed password<br/>and counts failed attempts
  ML-->>H: Redirect to <demo-domain>/capstone<br/>?code=one-time code and state
  H->>C: POST /api/chat/session<br/>code, code verifier, redirect URI
  C->>ML: POST /oauth2/token<br/>code and code verifier
  ML->>T: Before any token is issued
  T-->>ML: Remove aws.cognito.signin.user.admin
  ML-->>C: ID, access and refresh tokens
  C->>J: Fetch the public keys (cached)
  Note over C: Check the access token's signature,<br/>issuer, client, scope openid, expiry,<br/>then that its username is an active person
  C-->>H: Set-Cookie capstone_demo_session<br/>HttpOnly, SameSite=Strict
  H->>C: Later calls send the cookie, never a token
```

In words:

1. The visitor opens the demo. The host page asks the chat server who is signed in and, with no session, shows
   nothing of its own: it makes a random secret, the **code verifier**, and keeps it in the tab. It sends Cognito only
   the verifier's hash, the **code challenge**. The first screen the visitor sees is Managed Login's.
2. The browser goes to Cognito's `/oauth2/authorize` with the client id, the return address, `scope=openid` and the
   code challenge. The visitor signs in on Managed Login.
3. Cognito sends the browser back to `https://<demo-domain>/capstone` with a **one-time code**.
4. The host page passes the code and the verifier to our chat server, which calls Cognito's `/oauth2/token` with
   both. Cognito hashes the verifier, compares it with the challenge from step 2, and only then returns the ID, access
   and refresh tokens.
5. The chat server checks the access token, then sets an `HttpOnly` session cookie. The page's script never holds a
   token.

If the return in step 3 does not end in a session, the host does not send the browser to Managed Login again: Managed
Login's own session would send it straight back, in a loop. It shows the Sign-in prompt, "Sign-in did not finish",
with a Sign in button instead (the redirect loop guard).

PKCE is what makes a stolen code useless: whoever trades the code for tokens must show the verifier, and only the tab
that started the sign-in has it.

The owner's T008a step 9 plays the chat server's part by hand: `openssl` makes the verifier and challenge, the owner
signs in on Managed Login in the browser, and `curl` trades the code for tokens
([T008a](../../tools/infra/README.md#owner-check-before-phase-3-t008a)).

## 6. Tokens

Cognito returns three tokens:

- **ID token:** who signed in (the username and other details).
- **Access token:** what the holder may call; its `scope` claim lists that (`openid` for the demo).
- **Refresh token:** gets new ID and access tokens later without signing in again.

The ID and access tokens are each a **JWT**: base64 JSON (readable text, encoded) plus a signature. Anyone can read a
JWT; nobody can forge one, because only Cognito holds the private key that makes the signature. Our server checks the
signature against Cognito's public keys, which Cognito publishes at the pool's **JWKS** URL
(`https://cognito-idp.us-east-1.amazonaws.com/<pool id>/.well-known/jwks.json`). That is why the probe function
checks that the chat function's subnets can reach the JWKS: if they cannot, no token can be checked.

## 7. Scopes and the pre-token trigger

A token from Cognito's own sign-in API normally carries the scope `aws.cognito.signin.user.admin`, the self-service
scope. With it, the token's holder can call Cognito's self-service APIs on their own account, such as
`ChangePassword`. On shared demo accounts, one visitor could change a persona's password and lock every other
visitor out.

So a **pre-token-generation trigger** removes that scope. It is a small Lambda function,
`capstone-demo-cognito-pre-token`, that Cognito calls just before it issues every token (event version `V2_0`, which
needs the Essentials feature plan). It removes the scope from every access token. If the trigger fails, Cognito
issues no token at all. With the scope gone, `ChangePassword` fails with `NotAuthorizedException`; the owner's T008a
step 10 proves it.

Why not simply turn password sign-in off on the app client instead? Managed Login shows only the sign-in methods the
app client allows, so without a password flow the sign-in page would have no form and the personas could not sign in
([ADR 0091](../adr/0091-demo-domain-and-cognito-sign-in.md), Alternatives).

## 8. The domain pieces

The demo has its own address, `https://<demo-domain>`.

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/dabe5e13-081a-4188-b65c-e43b29c1639e/version/v0.1/edit)

```mermaid
---
title: "[Cloud - Identity] Demo domain and certificate pieces · spec-014"
---
flowchart TB
  reg["Porkbun, the registrar<br/>owns <demo-root-domain>, renews yearly"]
  subgraph zone["Route 53 hosted zone <demo-root-domain> (made by hand, outlives the stack)"]
    ns["NS records:<br/>four AWS name servers"]
    val["ACM validation CNAME record"]
    alias["<demo-domain><br/>A and AAAA alias records"]
  end
  acm["ACM certificate <demo-domain><br/>us-east-1, DNS validated"]
  cf["CloudFront distribution<br/>alternate domain name <demo-domain>,<br/>served with SNI"]
  client["Cognito app client<br/>callback and logout URL<br/>https://<demo-domain>/capstone"]
  chat["chat function<br/>COGNITO_REDIRECT_URI, COGNITO_CLIENT_ID"]
  reg -->|"points the domain at"| ns
  val -->|"proves we own the name"| acm
  acm -->|"HTTPS certificate for"| cf
  alias -->|"points the name at"| cf
  cf -->|"/api/chat/* behavior"| chat
  chat -->|"needs the client id"| client
  client -.->|"names our fixed URL, not<br/>CloudFront's generated name:<br/>no cycle"| alias
```

- **Route 53 hosted zone `<demo-root-domain>`:** the domain's DNS records in AWS. The owner made it by hand, outside the
  stack, so it outlives the stack. Porkbun, where the domain is registered, points the domain at the zone's four AWS
  name servers.
- **ACM certificate for `<demo-domain>`:** the certificate HTTPS needs. ACM proves we own the name by a DNS
  record it asks for, which the stack adds to the zone. It is in us-east-1 because CloudFront uses certificates only
  from there.
- **CloudFront alternate domain name:** the distribution answers on `<demo-domain>` with that certificate,
  and A and AAAA alias records in the zone point the name at the distribution.
- **Why it matters for sign-in:** before the domain, the return address would have been CloudFront's generated name
  (`*.cloudfront.net`). The app client would need that name, CloudFront sends `/api/chat/*` to the chat function, and
  the chat function needs the app client's id: three resources each waiting for another, a cycle CloudFormation
  cannot deploy. A fixed address known before the deploy breaks the cycle: the app client names
  `https://<demo-domain>/capstone`, and nothing in sign-in reads CloudFront's name.

## 9. How a sign-in reaches the data

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/ef45b32e-c6e4-4c94-975c-ba49259f5308/version/v0.1/edit)

```mermaid
---
title: "[Cloud - Identity] From sign-in to the data · spec-014"
---
flowchart LR
  subgraph authn["Authentication: who are you (Cognito)"]
    tok["Access token, checked by chat<br/>username = avery.collins"]
  end
  subgraph authz["Authorization: what may you do (our code and database)"]
    prof[("iam.user_profiles<br/>login = the Cognito username,<br/>an active person")]
    roles[("iam.roles<br/>role key: member, auditor")]
    chat["chat server<br/>resolves user id and role<br/>through fin_rdr_lgn"]
    ctx["signed internal context<br/>x-capstone-context: userId, role<br/>HMAC-SHA256"]
    dmcp["data-mcp<br/>checks the signature, then the role's<br/>access in fin (schema DSL)"]
    pool["the role's fin read pool<br/>member: fin_rdr_lgn<br/>auditor: audit_rdr_lgn"]
    pg[("PostgreSQL, tenant demo<br/>grants on each group role,<br/>row-level security on rows")]
  end
  tok -->|"1. username"| chat
  chat -->|"2. login lookup"| prof
  prof -->|"3. role_id"| roles
  chat -->|"4. sign user id and role"| ctx
  ctx -->|"5. each tool call"| dmcp
  dmcp -->|"6. pick the pool"| pool
  pool -->|"7. query as that login"| pg
```

1. The chat server reads the username from the checked access token.
2. It looks the username up as `iam.user_profiles.login`, and refuses anyone who is not an active person.
3. The profile gives the user id and the role (`iam.roles`).
4. The chat server signs `{ user id, role }` into the internal context header with HMAC
   ([ADR 0077](../adr/0077-signed-internal-context-between-services.md)). Neither the model nor the browser can set
   them.
5. On each data tool call, data-mcp checks the signature, then looks the role up in fin's role access, declared in the
   schema DSL ([ADR 0090](../adr/0090-roles-declared-in-the-schema-dsl.md)); an unknown role is refused.
6. It queries as the PostgreSQL login for that role's read group, and PostgreSQL's grants and row-level security
   decide which rows that login sees.

## 10. Where we are

- **Live after the owner's first deploy, proven by T008a:** the user pool and its lockdown, the pre-token trigger,
  the app client, Managed Login, the domain and certificate, and the three personas.
- **Phase 3:** the chat server's side: the code exchange (`POST /api/chat/session`), the `HttpOnly` session cookie,
  and checking the cookie's token on every request.
- **Phase 4 (built on the spec branch, #310):** the host page's side: the session check (`GET /api/chat/me`) before
  anything shows, with no session the browser sent straight to Managed Login (the Sign-in prompt only after a sign-in that did not
  finish), PKCE, the code sent to `POST /api/chat/session`, the header's
  name and Sign out, and `release-s3` putting the stack's `HostAuth` into `registry.json`. The first live sign-in
  follows the spec's merge and deploy; then the Claude API key goes into Secrets Manager, and visitors can chat.

## One-time setup versus every deploy

[Edit in Mermaid Chart](https://mermaid.ai/app/projects/e2e18107-db9e-4528-aeab-20b68ea8975f/diagrams/4dd61f9c-c92b-483b-8f1c-e4508134441b/version/v0.1/edit)

```mermaid
---
title: "[Cloud - Identity] One-time setup versus every deploy · spec-014"
---
flowchart TB
  subgraph once["One time, by the owner"]
    o1["Register <demo-root-domain> at Porkbun<br/>(auto-renews yearly)"]
    o2["Route 53 hosted zone,<br/>its name servers set at Porkbun"]
    o3["First deploy from the branch<br/>tools-infra:deploy (T008a step 4)"]
    o4["recreate: cut-over to Secrets Manager logins<br/>(refused from go-live, 2026-12-01)"]
    o5["provision-demo-users<br/>(again only with --rotate)"]
    o6["T008a checks: sign-in, scope,<br/>refused password change"]
    o7["Claude API key into Secrets Manager<br/>(Phase 4, no deploy replaces it)"]
  end
  subgraph each["Every merge to main: deploy.yml"]
    d1["verified head, or<br/>checks, e2e and sonar pass"]
    d2["deploy job: OIDC sign-in, guardrails"]
    d3["tools-infra:deploy<br/>CapstoneDemoStack"]
    d4["invoke-migrate install, then seed<br/>(new migrations applied here)"]
    d5["publish-s3, then release-s3"]
    d6["smoke test,<br/>restore the snapshot on failure"]
  end
  subgraph demand["On demand, by the owner"]
    r1["invoke-migrate --command reset --tenant demo"]
  end
  subgraph self["By itself"]
    s1["ACM renews the certificate<br/>while its validation record stays"]
  end
  o1 --> o2 --> o3 --> o4 --> o5 --> o6 --> o7
  o3 -.->|"after the merge to main"| d1
  d1 --> d2 --> d3 --> d4 --> d5 --> d6
```

### One time, by the owner

- **The domain at Porkbun.** Registered once; it renews yearly at Porkbun.
- **The Route 53 hosted zone and its name servers.** Made by hand on 2026-11-24, with Porkbun pointed at its four
  name servers. The stack only looks the zone up.
- **The certificate.** Issued on the first deploy. ACM then renews it by itself: it renews a DNS-validated
  certificate that is in use as long as its validation record stays in public DNS
  ([AWS: renewal for domains validated by DNS](https://docs.aws.amazon.com/acm/latest/userguide/dns-renewal-validation.html)).
  So never delete that CNAME record from the zone.
- **This first deploy, by hand from the branch.** Only because `deploy.yml` deploys from `main` alone; after spec
  014 merges, the workflow deploys every change.
- **`recreate`.** A one-time cut-over that drops the demo tenant's database and logins and installs them again with
  the passwords from Secrets Manager. The migration job refuses it from go-live, 2026-12-01.
- **`provision-demo-users`.** Creates the personas once; a later run keeps them, and sets new passwords only with
  `--rotate`.
- **The Claude API key.** Pasted once into the secret `capstone/demo/anthropic-api-key` in Phase 4. The stack creates
  that secret empty, and no deploy replaces its value.
- **The T008a checks.** Run once, before Phase 3.

### Every merge to `main`: `deploy.yml`

The deploy workflow runs on every push to `main`
([Deploy workflow](../../tools/infra/README.md#deploy-workflow-deployyml)):

1. **Checks:** a verified merge (a pull request head that already passed every check) goes straight to deploy.
   Otherwise the `checks` job (lint, typecheck, unit and functional tests, schema sync), the `e2e` job and the
   `sonar` job must pass first, with no AWS access.
2. **Deploy job:** signs in to AWS through OIDC (no stored key) and checks the cost guardrails.
3. **`tools-infra:deploy`:** deploys `CapstoneDemoStack` with CloudFormation.
4. **`invoke-migrate`:** runs `install`, then `seed`, on the migration Lambda.
5. **`publish-s3`, then `release-s3`:** publishes the web apps and points the registry at the new versions.
6. **Smoke test:** checks the live site; on a failure it restores the snapshot taken before the release.

### What changes the live database

- **Schema changes** are migrations. `install` applies any new ones on every deploy.
- **Demo data** is reset on demand by the owner:
  `pnpm nx run tools-infra:invoke-migrate -- --command reset --tenant demo`. It soft-deletes the personas' expenses
  and adds their sample sets again; nothing is removed. On AWS the Lambda takes no persona, so it resets the default
  personas (`avery.collins`, `jordan.patel`); `reset --persona <login>` works on the migration job's own command line
  ([platform-db-migrate-app commands](../../apps/platform/db-migrate/app/README.md#commands)). It leaves the chat
  rows, so it does not reset anyone's daily model-call cap. A scheduled reset is Later (#164,
  [ADR 0093](../adr/0093-daily-model-call-cap.md)).
- **`recreate`** only before go-live (above).

## Where to see it

Everything is in the AWS console in **us-east-1** (choose the Region at the top of the page), signed in to the demo
account. Look in the console; change things in code. A change made in the console becomes drift: CloudFormation keeps
comparing with its own last template, so the change stays until a later deploy that updates that resource overwrites
it, and meanwhile the code no longer describes what runs.

| What | Where in the console | What to look at |
|---|---|---|
| The whole stack | CloudFormation, Stacks, `CapstoneDemoStack` | **Events** (what each deploy did, and the first failure), **Resources** (every resource and its id), **Outputs** (`CognitoUserPoolId`, `CognitoUserPoolClientId`, `CognitoUserPoolDomain`, `CloudFrontUrl`, `HostAuth`) ([AWS: view stack information](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/cfn-console-view-stack-data-resources.html)) |
| Users | Cognito, User pools, `capstone-demo-users`, Users | the three personas and their status |
| App client | the same pool, **App clients** | `capstone-demo-web-client`: flows, callback and logout URL, scope, token lifetimes |
| Domain | the same pool, **Domain** | the prefix domain and its branding version (Managed login) ([AWS: managed login setup](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-managed-login.html)) |
| Sign-in page look | the same pool, **Managed login** | the branding editor, with the web client's style |
| Trigger | the same pool, **Extensions**, **Lambda triggers** | the pre-token-generation trigger and its function ([AWS: Lambda triggers](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-working-with-lambda-triggers.html)) |
| Certificate | Certificate Manager, in us-east-1 | `<demo-domain>`: status **Pending validation** until ACM sees the DNS record, then **Issued** |
| DNS records | Route 53, Hosted zones, `<demo-root-domain>` | the NS records, the validation CNAME, and the `demo` A and AAAA alias records |
| Site address | CloudFront, the distribution, **General** tab | the alternate domain name and its certificate ([AWS: alternate domain names](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-procedures.html)) |
| Functions | Lambda, Functions | `capstone-demo-cognito-probe`: the **Test** tab runs it with a test event, such as `{}`, and shows its result ([AWS: testing in the console](https://docs.aws.amazon.com/lambda/latest/dg/testing-functions.html)); also the chat, data-mcp, migration and pre-token functions |
| Logs and alarms | CloudWatch, Log groups and Alarms | one log group per function, `/aws/lambda/<function name>`; the error alarms for the migration, chat, data-mcp and pre-token functions |
| Secrets | Secrets Manager | the names under `capstone/demo/`; look at names and dates, never a value you do not need |
| Database | RDS, Databases | the instance's health and monitoring only. The console's query editor works only with Aurora clusters that use the Data API ([AWS: query editor](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/query-editor.html)), so it cannot reach this RDS for PostgreSQL instance |

Outside AWS:

- **GitHub Actions:** the repository's **Actions** tab, workflow **deploy**: each run's jobs, its summary and its
  reports.
- **Porkbun:** the `<demo-root-domain>` domain, its renewal and its name servers.
