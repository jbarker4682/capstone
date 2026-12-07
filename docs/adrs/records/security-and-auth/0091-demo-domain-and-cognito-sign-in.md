# 0091. The demo on its own domain, and Cognito password sign-in with the self-service scope removed by a trigger

- Status: Accepted
- Date: 2026-11-24
- Source: the owner's spec 014 fast track of 2026-11-24 (password sign-in with a pre-token-generation trigger that
  removes the admin scope; a domain of our own); the Cognito infrastructure plan
  `specs/014-demo-login/reviews/cognito-infra-plan/01-claude.md` (D1, D2), agreed in `02-gemini.md`; carried issue
  #265; replaces spec 014 research R2's refresh-only flows (`research.md:30`, `:33`) and the distribution's host name
  as the sign-in return address (`research.md:31`, `:68`)

## Terms

- **Cognito, user pool, app client, prefix domain, managed login, PKCE, JWKS:** see the [glossary](../../../glossary.md)
  (AWS: secrets and access; Web apps; Platform services).
- **Managed Login v2, branding style, pre-token-generation trigger, trigger source, feature plan, choice-based
  sign-in (`ALLOW_USER_AUTH`), self-service scope (`aws.cognito.signin.user.admin`):** see the
  [glossary](../../../glossary.md) (AWS: secrets and access).
- **Hosted zone, alias record, alternate domain name, ACM, DNS validation, SNI:** see the [glossary](../../../glossary.md)
  (AWS: web delivery).
- **CloudFormation cycle:** two resources that each need the other's value, so the template cannot deploy.
- **MAU (monthly active user):** the unit Cognito bills by.
- **Persona:** one of the demo's three predefined users (`avery.collins`, `jordan.patel`, `riley.morgan`).
- **CDK, CloudFormation, synth, OAC, VPC, dual-stack endpoint, secret source:** see the [glossary](../../../glossary.md).

## Context

Spec 014 signs the demo's visitors in as one of three personas through Cognito's hosted pages, with the
authorization code flow and PKCE. The demo user pool `capstone-demo-users` was deployed in spec 013 with no domain,
no users and a placeholder return address (`https://example.com`).

Research R2 planned to allow only refresh-token sign-in on the app client, so that no token could call Cognito's
self-service APIs, and set a stop gate: if Managed Login needs more, enable nothing until a compensating block on
password change and forgot-password is designed and approved. Managed Login offers what the client allows, and a
password form needs `ALLOW_USER_AUTH` (choice-based sign-in). A token from SDK sign-in (`InitiateAuth`) always
carries `aws.cognito.signin.user.admin`, and with it a user can call `ChangePassword` or `UpdateUserAttributes` on
their own account.

The sign-in return address was to be the distribution's generated host name. The chat function needs the app
client's id, CloudFront reaches the chat function, and the client would need CloudFront's host name: a
CloudFormation cycle. The owner then registered `<demo-root-domain>` and made its Route 53 hosted zone by hand
(2026-11-24).

## Decision

1. **Password sign-in, choice-based.** The web client allows `ALLOW_USER_AUTH` and `ALLOW_REFRESH_TOKEN_AUTH` only
   (`authFlows: { user: true }`), the code flow, scope `openid` only, no secret, and user-existence errors hidden. The
   pool allows password as its only first factor (`AllowedFirstAuthFactors: ["PASSWORD"]`), so choice-based sign-in
   offers one choice. Access and ID tokens last 60 minutes (`ACCESS_TOKEN_MINUTES`); refresh tokens keep 30 days.
2. **No self-service scope in any token.** A pre-token-generation trigger with event version `V2_0`
   (`capstone-demo-cognito-pre-token`, inline code, outside the VPC, no settings, no network call, no logging of the
   event) sets `scopesToSuppress: ["aws.cognito.signin.user.admin"]` on every event, whatever its trigger source. If
   it fails, Cognito issues no token (fail closed); an error alarm reports it. The pool's feature plan is pinned to
   Essentials, which `V2_0` needs.
3. **No self-service account at all.** Self sign-up stays off (admin-only creation), and account recovery is
   `admin_only`, so the hosted pages show no sign-up and no forgot-password link. Together with item 2 this is the
   compensating block research R2's stop gate asks for.
4. **The demo's own domain.** The site is `https://<demo-domain>`: the existing CloudFront distribution with
   that alternate domain name and its own ACM certificate (us-east-1, DNS-validated in the hand-made zone, SNI), and
   A and AAAA alias records in that zone. The stack looks the zone up by id and name (`HostedZone.fromHostedZoneAttributes`),
   never creates it, and needs no AWS call at synth. `CloudFrontUrl` gives the demo address.
5. **A fixed return address.** Sign-in and sign-out return to `https://<demo-domain>/capstone`
   (`SIGN_IN_RETURN_URL`), one constant used for the client's callback and logout URLs, the chat function's
   `COGNITO_REDIRECT_URI` and the `HostAuth` output. No resource reads the distribution's host name for sign-in, so
   the cycle cannot form; a unit test checks the template has none.
6. **Managed Login v2 on Cognito's prefix domain.** `capstone-demo-users.auth.us-east-1.amazoncognito.com`, with a
   branding style for the web client (Cognito's own look), not a custom auth domain.
7. **Personas provisioned by the owner.** `tools-infra:provision-demo-users` creates each missing persona with
   `AdminCreateUser` (no invitation) and a permanent random password, printed once to the owner's terminal; no file,
   setting or template holds it ([ADR 0089](0089-secrets-off-the-file-system.md)). The Cognito username is the
   persona's login (`iam.user_profiles.login`).
8. **The sign-in option is picked once.** The stack sets the chat function's `AUTH_MODE` and `HostAuth`'s `kind` from
   one constant, `DEMO_AUTH_KIND = 'cognito'` (Principle VII, [ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md)).

## Consequences

- A signed-in user cannot change their password or attributes through Cognito with their own token; only the owner
  can, with AWS credentials. The owner's live check (spec 014 T008a) proves this, and the hosted pages' missing links,
  before Phase 3 starts.
- An SDK sign-in token, once the scope is removed, may carry no scope at all; Phase 3's verifier requires `openid`, so
  such a token cannot open a chat session.
- Every sign-in and refresh runs the trigger once; a trigger error stops all sign-ins until fixed.
- The `*.cloudfront.net` address still serves the site, but sign-in returns only to `<demo-domain>`.
  `deploy.yml`'s release and smoke steps and `tools-deploy` read `CloudFrontUrl`, so they use the demo address with no
  change of their own.
- The hosted pages' address is not under `<demo-root-domain>`; the cost is cosmetic.
- The certificate validates only while the registrar points `<demo-root-domain>` at the zone's name servers.
- Cost: Cognito Essentials is free under 10,000 MAU; the trigger's and the probe's Lambda runs, the certificate, alias
  queries to CloudFront and SNI are free or cents a month.
- The persona list is typed out in `tools/infra/src/names.ts` (`DEMO_PERSONA_LOGINS`), since a tool cannot import a
  library; a persona renamed only in iam-data gets no Cognito user, and Phase 3 then refuses that user rather than
  sign in the wrong person.

AWS documentation relied on:

- "The forms of authentication that are available to your users are dependent on the configuration of your user pool
  and your app client. Implement the `ALLOW_USER_AUTH` flow in your app client, and Amazon Cognito prompts users to
  select a sign-in method from the available options."
  ([choice-based sign-in in managed login](https://docs.aws.amazon.com/cognito/latest/developerguide/authentication-flows-selection-managedlogin.html))
- "Tokens from SDK authentication (`InitiateAuth`) include this scope. Tokens from managed login include it only if
  the app client allows the scope and the request asks for it."
  ([troubleshooting](https://docs.aws.amazon.com/cognito/latest/developerguide/troubleshooting.html))
- "Removal of `aws.cognito.signin.user.admin` prevents API requests by the user to read and modify their own profile
  with the Amazon Cognito user pools API."; "In user pools with the Essentials or Plus feature plan, you can generate
  the version two or `V2_0` trigger event with access token customization."; the trigger sources
  `TokenGeneration_HostedAuth`, `TokenGeneration_Authentication`, `TokenGeneration_RefreshTokens`,
  `TokenGeneration_NewPasswordChallenge` and `TokenGeneration_AuthenticateDevice`; `TokenGeneration_ClientCredentials`
  only on `V3_0`
  ([pre token generation trigger](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-pre-token-generation.html))
- "The `admin_only` option prevents self-service account recovery."
  ([RecoveryOptionType](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_RecoveryOptionType.html))
- "There isn't a cost difference between the Amazon Cognito domain option and the custom domain option. The only
  difference is the domain in the web address that you direct your users to."
  ([prefix domain](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-assign-domain-prefix.html))
- "To use an ACM certificate with Amazon CloudFront, you must request or import the certificate in the US East (N.
  Virginia) region." and "Public and private certificates provisioned through AWS Certificate Manager for use with
  ACM-integrated services, such as Elastic Load Balancing, Amazon CloudFront, and Amazon API Gateway services are
  free." ([ACM FAQs](https://aws.amazon.com/certificate-manager/faqs/))
- "Route 53 doesn't charge for queries to Alias records that are mapped to a CloudFront distribution."
  ([Route 53 FAQs](https://aws.amazon.com/route53/faqs/))
- "the Amazon Cognito user pools SKU and Essentials SKU are free for the first 10,000 MAUs"
  ([Cognito FAQs](https://aws.amazon.com/cognito/faqs/))

## Alternatives considered

- **Refresh-only flows on the client (research R2):** Managed Login cannot show a password form with them, so the
  personas could not sign in.
- **Restricting flows to SRP or to the hosted pages only:** SDK sign-in would still be possible with any allowed flow
  and its tokens would still carry the self-service scope; only removing the scope blocks the self-service APIs.
- **A custom auth domain (`auth.<demo-root-domain>`):** the same price, but a second certificate, an alias record to
  Cognito's own distribution, and an A record on the apex `<demo-root-domain>`, which has none; Cognito refuses the
  subdomain without it.
- **The distribution's generated host name as the return address:** forms the cycle above, and changes if the
  distribution is ever replaced.
- **The zone in the stack:** the zone must outlive the stack (the registrar points at its name servers), so it was
  made by hand and is only looked up.
- **Personas as CloudFormation `AWS::Cognito::UserPoolUser` resources or a custom resource:** no permanent password,
  or a password in the template, the event or the logs.
