# Quickstart: Validating Spec 014 (Demo Login with Persona Users)

## Terms

- **Managed Login v2, PKCE, OAC, `AUTH_MODE`, `AuthStrategy`:** see [research.md](research.md#terms) and [spec.md](spec.md#terms-mandatory).
- **`ExplicitAuthFlows`:** the Cognito app client's list of sign-in methods it accepts outside the hosted pages; here only token refresh (`ALLOW_REFRESH_TOKEN_AUTH`).

## 1. Local Verification (No AWS Credentials Required)

1. Run affected schema-sync, lint, typecheck, unit, and functional suites (`AUTH_MODE=local` for existing suites; local OIDC/JWKS stub for auth suites):
   ```bash
   pnpm nx affected -t schema-sync lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
   ```
2. Run e2e suites (after asking the owner per `AGENTS.md` §4):
   ```bash
   pnpm nx affected -t typecheck-e2e e2e --skip-nx-cache
   ```
3. Verify local dev mode (`AUTH_MODE=local`, `registry.auth` omitted) works without Cognito configuration (`GET /api/chat/health` `200`, `GET /api/chat/me` returns `local.developer`).

## 2. AWS Post-Deploy Validation (Owner-Run, `T021`)

1. Deploy `CapstoneDemoStack` and run `deploy.yml` (updates `registry.json` `auth` via `release-s3`).
2. **Cognito reachability and Managed Login (checked before Phase 3, T008a, #265):** confirm T008a's recorded result: from inside the chat Lambda's subnets, `https://<prefix>.auth.us-east-1.amazoncognito.com` and `https://cognito-idp.us-east-1.amazonaws.com` answered, and Managed Login v2 sign-in worked with `ExplicitAuthFlows` exactly `['ALLOW_REFRESH_TOKEN_AUTH']`. Nothing switches after deploy.
3. Run `db-migrate` `install` (expand/contract `iam` migration) and `db-migrate` `seed` (populates `avery.collins` and `jordan.patel` samples).
4. Provision Cognito persona passwords (owner-only, never committed):
   ```bash
   pnpm nx run tools-infra:provision-demo-users -- --user-pool-id <CognitoUserPoolId>
   ```
5. **Live stop-gate — Managed Login v2, `ChangePassword` refusal, no self-signup/forgot-password, & 5-attempt lockout:**
   - Open `${CloudFrontUrl}/capstone`, confirm Sign-in prompt is shown (no chat mounted), click Sign in, verify no self-signup or forgot-password links appear, and sign in as `avery.collins`.
   - **Stop gate (research R2):** if Managed Login v2 sign-in does not work with `ExplicitAuthFlows` exactly `['ALLOW_REFRESH_TOKEN_AUTH']`, **stop**: enable no further flow until a compensating block on password change and forgot-password is designed and approved.
   - Confirm `Frame` displays `Avery Collins (avery.collins) · CEO` and `Sign out`, `capstone_demo_session` is `HttpOnly`, and `aws cognito-idp change-password --access-token ...` is refused (no `aws.cognito.signin.user.admin` scope).
   - Confirm 5 failed attempts trigger progressive lockout and host Sign-in note explains it.
6. **JWKS egress & cache-isolation check:**
   - Confirm `GET /api/chat/me` and `/api/chat/conversations` return `200` with `Cache-Control: private, no-store`.
   - Sign out as `avery.collins` and confirm the next **Sign in** shows the credential form (the Cognito session ended), then sign in as `jordan.patel` and confirm `/me` and `/conversations` immediately return Business Manager's identity and distinct expenses (zero cached CEO data).
7. **Auditor read-only check:**
   - Sign in as `riley.morgan`; confirm chat turns succeed and expenses + row change history from both `avery.collins` and `jordan.patel` are visible (including on `POST /turns/:id/refresh`).
   - Attempt to add/edit/delete an expense; confirm refusal (`403` / read-only message) with zero rows modified.
8. **Unauthenticated rejection & `503` vs `401` check:**
   - Sign out, confirm `/capstone` shows the Sign-in prompt, and `GET /api/chat/conversations` without a cookie returns `401 { "error": "unauthorized" }` while `GET /api/chat/health` returns `200`.
