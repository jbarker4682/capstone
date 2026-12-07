# 0068. Chat in the VPC with Bedrock and X-Ray endpoints, a data-mcp service behind an `AWS_IAM` URL, and secrets by name

- Status: Accepted; amended by [0070](../data-governance-and-audit/0070-unit-of-work-orchestrator.md) (item 4's parameters are named after each
  login: chat reads `demo/{chat_wrtr_lgn,fin_rdr_lgn,chat_fin_orc_lgn}`, the orchestrator login in place of the fin
  writer's, and data-mcp `demo/fin_rdr_lgn`); items 4 and 5 amended by [0089](../security-and-auth/0089-secrets-off-the-file-system.md)
  (each secret is an AWS Secrets Manager secret its function may read by name; the two context keys are generated
  by Secrets Manager)
- Date: 2026-11-15
- Source: spec 012 Phase 7 (issue #221), task T032a; plan
  `specs/012-agent-chat-mcp/reviews/phase-7-plan/01-claude.md` (private `capstone-governance-logs` archive) P5, Q10-Q12, agreed in
  `02-gemini.md` and approved in `03-owner.md`; built in `tools/infra/src/demo-stack.ts` (synthesized and
  unit-tested, not yet deployed). Supersedes [ADR 0062](0062-aws-demo-hosting.md) items 6 and 7 and its "about $20 a
  month", and [ADR 0063](../observability/0063-tracing-manual-spans-and-browser-relay.md)'s rejection of an X-Ray interface endpoint
  on cost.

## Terms

- **VPC, Lambda, Lambda Function URL, LWA (Lambda Web Adapter), RDS, SSM Parameter Store, SecureString, SigV4, X-Ray,
  Transaction Search, Dual-stack, Egress-only internet gateway, NAT gateway, OAC (Origin Access Control), Interface
  VPC endpoint, Inference profile, MCP (Model Context Protocol):** see the [glossary](../../../glossary.md).
- **Private DNS (on an interface endpoint):** the service's usual host name (`bedrock-runtime.us-east-1.amazonaws.com`)
  resolves inside the VPC to the endpoint's private address, so code keeps its usual endpoint.
- **`AWS_IAM` auth (Function URL):** every call must be SigV4-signed by a principal allowed `lambda:InvokeFunctionUrl`
  and `lambda:InvokeFunction`; any other call is refused before the function runs.
- **`BUFFERED` / `RESPONSE_STREAM`:** a Function URL returns the whole response at once, or streams it as it is
  written (the chat turn's server-sent events).
- **Internal context secret:** the key the chat service signs each MCP call's acting user and trace with (HMAC), and
  the data-mcp service checks (`platform-shared-iam-data`).
- **Key rotation:** replacing a key without downtime, while the old one is still accepted for a while.
- **CDK context flag:** a value passed to `cdk synth` or `cdk deploy` (`-c name=value`) that the stack code reads.

## Context

Spec 013 deployed the walking skeleton with the chat Lambda outside the VPC (ADR 0062 item 6), since the chat API did
not use the database yet, and with no route to X-Ray from inside the VPC (ADR 0063 item 5). Spec 012 makes the chat
API run real turns on AWS: each turn reads and writes the tenant database, calls Claude Haiku 5.5 on Bedrock, calls
the data tools through MCP, and sends its spans to X-Ray. The VPC has no NAT gateway and reaches AWS only over IPv6
(ADR 0062 item 4); Bedrock Runtime and X-Ray have no dual-stack endpoint in `us-east-1`. The data tools run in their
own service (`platform-data-mcp-app`), which must be callable by the chat service and nothing else. ADR 0062 loads
secrets by reading the whole `/capstone/demo/secrets` folder, which also holds the admin and migrator passwords.

## Decision

1. **The chat Lambda moves into the VPC** (`capstone-demo-chat-api`): egress subnets, IPv6 for dual-stack, its own
   security group, PostgreSQL ingress on 5432 from that group. Its timeout goes from 60 s to 150 s, past the turn's
   own deadline (`MODEL_TIMEOUT_MS`, 120 s), so the service ends and records a slow turn, not Lambda. Its settings are
   real: `DATABASE_URL` names database `demo` with TLS and no login (each service puts its own login in),
   `MODEL_PROVIDER=bedrock`, `BEDROCK_MODEL_ID=us.anthropic.claude-haiku-5-5` (the US inference profile),
   `DATA_MCP_AUTH=aws_iam`.
2. **Two interface endpoints, one zone:** `bedrock-runtime` and `xray`, private DNS on, in the egress subnet of
   `us-east-1a` only, behind a security group that takes 443 only from the chat and data-mcp groups (`open: false`).
   One zone keeps the cost at two endpoint-hours; a zone outage takes chat's model and trace calls with it, which the
   demo accepts.
3. **A data-mcp Lambda** (`capstone-demo-data-mcp`): the same LWA layer and `run.sh` as chat, in the VPC with its own
   security group and 5432 ingress, a 30 s timeout (one MCP request is one read), and a `BUFFERED` Function URL with
   `AWS_IAM` auth. Only chat is granted it (`grantInvokeUrl`); chat signs each call with SigV4 for service `lambda`
   (`sigv4Fetch` in `platform-shared-telemetry`) over the HMAC context headers. It sends its spans to X-Ray through
   the endpoint.
4. **Secrets by name, not by folder.** Each function's role may `ssm:GetParameters` on exactly the parameters it
   reads, and no path: chat `demo/{chat_app,fin_reader,fin_writer}` and `context/current`; data-mcp `demo/fin_reader`
   and `context/{current,previous}`. `SSM_SECRET_FILES` maps each parameter name to its file under `/tmp/secrets`;
   `materializeSsmFiles()` in `platform-shared-postgres` fetches them in one call at cold start, writes them `0600`
   in `0700` folders, and does nothing when the variable is unset (local runs keep their files). A folder grant is
   ruled out because `GetParametersByPath` "isn't authorized against the individual parameters that it returns".
   The migration job keeps its folder read (ADR 0062 item 7).
5. **The context secret has two slots** under `/capstone/demo/context/`: `current` (chat signs with it, data-mcp
   checks it) and `previous` (data-mcp still accepts it). `verifyInternalContext` takes a list of keys.
   `tools-infra:init-secrets` creates both, 32 random bytes each, never overwriting. Rotation: put the new key
   into `previous`, update data-mcp's configuration, swap the slots (new into `current`, old into `previous`), then
   update chat's (a configuration update makes new instances fetch the files again). Each key is accepted by every
   data-mcp instance before any chat instance can sign with it. The steps are in
   [tools/infra/README.md](../../../../tools/infra/README.md#rotating-the-context-secret).
6. **Bedrock is off until the spend cap and login land.** The `bedrock:InvokeModel` grant (the inference profile and
   the foundation model in `us-east-1`, `us-east-2`, `us-west-2`) is added only with `-c bedrockEnabled=true`
   (default off). Off, the service starts and `/health` passes; Bedrock refuses each call before any token is billed,
   so a turn fails as `model_error`. The owner turns it on once #164 (spend cap) and #93 (login) are done.
7. **The budget ceiling is $50 a month** (`BUDGET_CEILING_USD`, checked by `verify-guardrails`; the account's
   monthly budget is $50). Fixed cost about $28.42: $13.82 for the spec 013 skeleton (spec 013 plan.md 65) plus 2 x
   $7.30 for the two endpoints in one zone (spec 013 plan.md 423). That leaves about $21.58 for usage, mostly model
   tokens ($0.11 input / $0.55 output per 1M on Haiku 5.5).

## Consequences

- `platform-shared-postgres` now loads a secret that is not a PostgreSQL password (the context key), so ADR 0062's
  reason for keeping SSM loading there ("every secret it materializes is a PostgreSQL password") no longer holds. It
  stays there because the library already holds the dual-stack SSM client and the secret-file writer; a second user of
  that code outside the database would justify its own library.
- One turn uses two Lambda executions (chat and data-mcp) out of the account's shared 10, which the migration job
  also uses.
- With Bedrock on and no spend cap, the worst case (five turns at once, about $0.0043 a turn) is about $92.66 a day,
  so the $21.58 left would last about six hours; this is why item 6 keeps it off.
- The migration job still exports no spans: the endpoint group admits only chat and data-mcp, and ADR 0063 item 5
  stands for it.
- The owner, by hand, before the deploy: `pnpm nx run tools-infra:init-secrets` (without the context parameters both
  cold starts fail), Bedrock model access for Haiku 5.5 once AWS verifies the account; after the deploy, one turn's
  trace in Transaction Search. Whether `/v1/traces` works through the X-Ray endpoint is checked live then: the
  CloudWatch OTLP page documents private connectivity for metrics only.

## Alternatives considered

- **Chat outside the VPC, as in spec 013:** no route to the database, which sits in isolated subnets.
- **A NAT gateway:** about $32 a month, more than the two endpoints together.
- **Endpoints in both zones:** about $29.20 a month for the two, against $14.60, for an availability the demo does
  not need.
- **The data tools inside the chat Lambda:** spec 012 puts them behind an MCP server in their own service
  ([ADR 0041](../agent-chat-and-ai/0041-mcp-tools-through-an-agent-host.md)), the same split as locally; running them in-process on AWS
  only would leave the deployed MCP path untested.
- **The context secret beside the passwords** (`/capstone/demo/secrets/demo/internal_context`, Q10 option A): the
  migration job's folder read would fetch it too.
- **Rotation as copy `current` to `previous`, put a new `current`, update data-mcp, then chat** (the plan's first
  order, Q10): a chat instance that starts cold before data-mcp's update finishes signs with a key the older data-mcp
  instances refuse (found while writing the docs, owner approved the change 2026-11-15).
- **Reusing `materializeSsmSecrets`:** it reads the whole folder, which needs the path grant item 4 rules out.
- **Deploying with Bedrock on** (Q12 option A): relies on #164 landing before the merge; a day of runaway turns costs
  more than the month's ceiling.
