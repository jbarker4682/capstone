# 0094. Live settings through an injected parameter source: Parameter Store on AWS

- Status: Accepted
- Date: 2026-11-26
- Source: issue "Demo hardening: model spend cap and demo data reset for the 12-1 live demo" (#164), its
  plan (`.agents/plans/issue-262-batch-0-demo-blockers/164-demo-hardening.md`, a local plan file that was never in the repository); the owner's choice of
  2026-11-26 (the cap changeable without a code change or a deploy, from Parameter Store); beside
  [ADR 0089](../security-and-auth/0089-secrets-off-the-file-system.md), follows [ADR 0081](../agent-chat-and-ai/0081-pluggable-by-injection.md)

## Terms

- **Live setting:** a setting read on each use, not once at start, so a new value takes effect without a restart.
- **Parameter source:** the injected interface live settings are read through (`ParameterSource`).
- **SSM Parameter Store, dual-stack, secret source, composition module, option registry, selection key:** see the
  [glossary](../../../glossary.md).

## Context

The daily model-call cap ([ADR 0093](../agent-chat-and-ai/0093-daily-model-call-cap.md)) must change without a code change or a deploy.
A Lambda's environment variables are read once, at a copy's start, and change only through the function's
configuration, which a later deploy may reset. Secrets are already read at run time through the injected secret
source (ADR 0089), but a setting is not a secret, and one `SECRET_SOURCE` serves every secret. The demo's subnets
have no NAT and reach AWS over IPv6 only; SSM has a dual-stack endpoint in us-east-1 (`ssm.us-east-1.api.aws`, AWS
General Reference, "AWS Systems Manager endpoints and quotas"), and standard parameters at standard throughput are
free (40 reads a second per account and Region).

## Decision

- **The contract:** `ParameterSource { get(name) }` (raw text, or unset), `ParameterSourceAdapter`, `ParameterError`
  and `readLiveSetting(source, setting)` in `runtime-agnostic-shared-config`, beside `readSetting`: a live setting
  has exactly a start-up setting's default and error rules.
- **The options:** `platform-shared-parameters`, its composition module `parameterSources` with `env` (the process
  environment, local runs and tests) and `aws-ssm-parameter-store`, selected by `PARAMETER_SOURCE` (default `env`).
- **On AWS:** `GetParameter` for `PARAMETER_PREFIX` + the setting's name, on the dual-stack endpoint; each result kept
  a minute per process; a missing parameter is unset, so the default applies; any other failure is a
  `ParameterError` naming the parameter, never a value, and is not kept.
- **The stack:** each service gets `ssm:GetParameter` under its own prefix only (the chat service's
  `/capstone/demo/chat/`) and creates no parameter, so no deploy writes or resets a value.
- **In the service:** a live setting falls back to its default, with one `setting unreadable` warn line, when its
  value is invalid or cannot be read, so a bad parameter never stops a request and never lifts a limit.
- **SSM holds settings, never secrets:** secrets stay in Secrets Manager behind the secret source.

## Consequences

- The owner changes a live setting with one `aws ssm put-parameter` (or the console); every copy uses it within a
  minute.
- A new live setting in a service is one `Setting` and one `liveSetting(...)` line; no new grant or setting.
- A typo in a live setting shows only as the warn line and the default, not as a start-up error.
- One more AWS SDK client (`@aws-sdk/client-ssm`), at the catalog's one AWS SDK version.

## Alternatives considered

- **Environment variables only:** changed through the function's configuration, which a deploy may reset.
- **The Parameters and Secrets Lambda Extension:** no npm dependency, but a Lambda layer and a localhost port the
  local runs and tests do not have.
- **AWS AppConfig:** deployment strategies and validators, but an application, environment and profile to declare;
  more than one number needs.
- **Secrets Manager through the secret source:** no new dependency, but $0.40 a month per value, and settings would
  follow the secrets' store.
- **Our own SigV4-signed calls on `fetch`:** signing, retries and credential refresh to own and test.
