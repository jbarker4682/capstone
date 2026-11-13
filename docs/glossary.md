# Glossary

One plain-words definition per term used in this repository's docs. Every README, ADR, spec document and other doc
has a `## Terms` section defining the terms it uses; it may define a term inline or link here. A change that
introduces a new term adds it here (AGENTS.md section 5).

Entries are alphabetical within each group. Where a decision record explains why we use something, the entry links
it.

## Workspace and workflow

- **ADR (Architecture Decision Record):** a short file in `docs/adr/` recording one decision, its context, and the
  alternatives rejected. See [ADR 0001](adr/0001-record-architecture-decisions.md).
- **Affected:** Nx's way of running tasks only for projects changed between two commits (the **base** and **head**
  SHAs).
- **Catalog (pnpm):** the `catalog:` list in `pnpm-workspace.yaml` holding the one version of a package that projects
  refer to as `catalog:`.
- **Competency:** a skill area the capstone demonstrates, tracked in [competencies.md](competencies.md) and in each
  project README's `## Competencies` section.
- **Consult:** a design question put to three AI seats (Grok, Gemini, a blind Claude) who answer and cross-examine;
  see [ADR 0051](adr/0051-multi-model-design-consult.md).
- **Contention record:** a file listing each point where Claude's review conflicts with another model's claim, with
  verbatim proof (URL and quote, code, or run data) and the outcome; kept in `specs/<spec>/reviews/`.
- **Critique:** the plan review that Grok, Gemini and Claude run over a spec's artifacts before its phases start;
  see [ADR 0044](adr/0044-critique-covers-design-documents.md).
- **Entry-point library:** an internal shared library that wraps a third-party framework's common uses, so it is the
  only project that imports that framework; `platform-shared-tracing` is the one for the OpenTelemetry API.
- **Exact pin:** a dependency declared as one version (`1.16.0`) rather than a range (`^1.16.0`); updates cannot move
  it, only a newer parent release or an override.
- **Git hook (pre-commit):** a script git runs before each commit; a non-zero exit stops the commit. The repo's
  hooks live in `.githooks/`, turned on by `pnpm install` (`core.hooksPath`).
- **Hand-off:** the per-branch file a session writes so the next session can continue; see
  [ADR 0054](adr/0054-hand-off-per-branch.md); one writer per stage, see [ADR 0060](adr/0060-one-spec-workflow.md).
- **Housekeeping change:** a change to a Spec Kit artifact that only ticks checkboxes, renumbers references, or
  fixes typos or links; it needs no new critique round; see
  [process.md](ai-workflow/process.md#changes-during-a-phase).
- **Implicit dependency:** a project-graph edge declared in `package.json` `nx.implicitDependencies`, for a link no
  import shows (an e2e project and the apps it deploys), so affected runs reach it.
- **Lighthouse CI (LHCI):** Google's runner that audits pages with Lighthouse several times and fails on score
  budgets; run here by `tools-test-e2e`'s `e2e-lhci`.
- **Lockfile (`pnpm-lock.yaml`):** the file recording the exact version pnpm installed for every package; written by
  `pnpm install`, never edited by hand.
- **Micro-plan:** the AGENTS.md section 0.1 plan for one small change (files, exact change, why, alternatives),
  approved by the owner with no second-model review; see
  [process.md](ai-workflow/process.md#changes-during-a-phase).
- **Milestone workflow:** one GitHub issue and commit per spec phase, one branch and squash-merged PR per spec; see
  [ADR 0021](adr/0021-milestone-workflow.md).
- **Minimum release age:** pnpm's wait (1,440 minutes by default) before it installs a newly published version; the
  built-in default still installs a newer one when nothing older is in range.
- **Nx:** the monorepo build system; it knows the project graph and runs tasks (lint, test, build) per project. See
  [ADR 0002](adr/0002-nx-monorepo-on-pnpm.md).
- **Nx Cloud remote cache:** a shared store of task results so CI and machines reuse each other's work; see
  [ADR 0023](adr/0023-nx-cloud-remote-cache.md).
- **`nrwl/nx-set-shas`:** Nx's GitHub Action that sets the affected base SHA to the last commit whose CI succeeded.
- **Override (pnpm):** an `overrides:` entry in `pnpm-workspace.yaml` that forces a package's version across the
  workspace; `parent>child` limits it to one parent's dependency.
- **Peer dependency:** a package a library expects the project using it to install alongside it, instead of
  installing its own copy.
- **Phase plan:** the plan for one implementation phase, written by Claude Code and reviewed by Gemini through an
  exchange before the owner approves it; see [ADR 0060](adr/0060-one-spec-workflow.md).
- **pnpm:** the package manager used for all installs in this repo.
- **pnpm audit:** pnpm's check of the installed packages against known advisories; `--fix=update` re-resolves the
  lockfile, `--fix` writes overrides.
- **SHA:** a commit's ID in git.
- **Spec Kit:** the spec-driven workflow (spec, plan, tasks) behind `specs/`; see
  [ADR 0006](adr/0006-spec-driven-workflow.md).
- **Tools project:** a `tools/*` project, holding what is used to develop, test, publish and deploy apps; its code
  never ships in an app's runtime output, and other projects take it as a devDependency.
- **Transitive dependency:** a package pulled in by another package, not listed in a project's own `package.json`.

## CI and GitHub

- **Annotation (GitHub Actions):** a warning or error message a step prints as `::warning title=...::text`; GitHub
  shows it on the run's page and the pull request.
- **Artifact attestation:** a signed record, made by `actions/attest-build-provenance`, of which workflow run and
  commit built a file; `deploy.yml` attests the SBOM only while the repository is public, since on its GitHub plan
  attestations work only for public repositories.
- **Auto-merge:** GitHub merges a pull request by itself once every required check passes (`gh pr merge --auto`);
  turned on per repository (`allow_auto_merge`).
- **CI base:** the commit `nx affected` compares against; `tools-infra`'s `ci-base` picks the last commit on the
  branch whose CI passed and that is still in the branch's history, else the merge base with `main`.
- **Commit status:** a named state (`pending`, `success`, `failure`, `error`) set on one commit through GitHub's API;
  `ci.yml` reports its result as the `verify` status on the commit it tested.
- **CWV (Core Web Vitals):** Google's page experience measures: loading (LCP), responsiveness (INP; TBT in the lab)
  and layout stability (CLS); field data comes from real browsers, lab data from Lighthouse.
- **Dependabot:** GitHub's service that reports known vulnerabilities in a repository's dependencies and can open
  pull requests that upgrade them.
- **GHSA:** the ID of a GitHub security advisory (`GHSA-xxxx-xxxx-xxxx`); Dependabot alerts and `pnpm audit` name
  advisories by it.
- **Deploy workflow (`deploy.yml`):** `.github/workflows/deploy.yml`, which runs on a push to `main` (or by hand for
  a pointer rollback): a `verify` job runs every test with no AWS access, then a `deploy` job signs in through OIDC,
  deploys the demo stack, releases the web apps and smoke-tests the live site. See `tools/infra/README.md`.
- **Flaky task:** a task that fails and then passes on a rerun with no code change; CI reports it as a warning
  instead of hiding it.
- **GitHub Environment:** a named deploy target in a GitHub repository (here `demo`) with its own secrets and rules,
  such as which branches may deploy to it; a job that names it gets its secrets, and the AWS deploy role trusts only
  jobs in it.
- **gitleaks allowlist:** entries in `.gitleaks.toml` that drop a finding when its rule and matched text fit a
  pattern (here: content digests next to key-like names); `.gitleaksignore` drops single findings by fingerprint.
- **Job summary:** the Markdown a GitHub Actions job writes to `$GITHUB_STEP_SUMMARY`, shown on the run's page.
- **Last-push approval (`require_last_push_approval`):** a ruleset setting that requires the most recent push to a
  pull request to be approved by someone other than the person who pushed it.
- **PR gate:** `.github/workflows/ci.yml`, the checks a pull request must pass before it merges into `main`; run by
  hand with `/milestone verify` or a `/verify` comment.
- **Required status check:** a check or commit status that must be green on a pull request's latest commit before
  GitHub lets it merge; set in a ruleset.
- **Ruleset:** a set of GitHub rules on branches (pull request required, reviews, required status checks); a bypass
  actor may skip it. A **no-bypass** ruleset names no bypass actor, so not even a repository admin can skip it.
- **SBOM (software bill of materials):** the list of every library a build ships, with versions and licenses;
  `pnpm sbom` writes it in CycloneDX format.
- **SHA pinning:** naming a GitHub Action by its full 40-character commit SHA (with the version as a comment), so a
  moved tag cannot change what runs.
- **Smoke test:** a short test run right after a deploy that checks the main paths work on the real site (pages
  render, the API answers); `host-e2e:smoke`, run by `deploy.yml`, whose failure restores the pre-release snapshot.
- **Task-level retry:** rerunning only what failed: Vitest retries a failed test once on CI, and `ci.yml` reruns the
  failed Nx tasks once before it reports a failure.
- **`workflow_dispatch`:** the GitHub Actions trigger for a run started by hand (`gh workflow run`); its job results
  do not count as a pull request's checks, so `ci.yml` reports through a commit status.

## Web apps

- **Host app:** the shell web app that loads the other web apps (micro-frontends) at runtime.
- **Micro-frontend:** a web app built and released on its own and loaded into the host at runtime; see
  [ADR 0015](adr/0015-micro-frontend-contract.md).
- **Module Federation:** the bundler feature that lets the host load another app's code at runtime; see
  [ADR 0017](adr/0017-module-federation.md).
- **Pointer rollback:** going back to an earlier release by pointing `registry.json` at a version already published,
  with nothing rebuilt (`release-s3 --registry-override <app>=<version>`; `deploy.yml`'s `rollback_registry` input).
- **Pre-release snapshot:** copies of the live `registry.json` and host page that `release-s3` saves before it
  releases, with a list of which did not exist, so a failed smoke test can restore both (`release-s3 --restore`).
- **Registry (`registry.json`):** the file mapping each app to the release the host should load; changing it
  releases or rolls back an app. See [ADR 0018](adr/0018-registry-and-immutable-releases.md).
- **Target size (WCAG 2.5.8):** the WCAG 2.2 AA rule that each clickable target is at least 24×24 CSS pixels, or has
  24px of clear space around it. axe-core ships it off; `checkA11y` and Lighthouse run it.

## Platform services

- **Token bucket:** a rate limiter holding up to N tokens that refill at a steady rate; each request takes one, and a
  request finding none is refused, so short bursts pass but a sustained flood does not.

## Data

- **Group role, login:** PostgreSQL roles per tenant database: a group role (such as `fin_reader`) holds a set of
  grants and cannot sign in; a login (the admin, the migrator, one per group role) signs in with its own password.
  See [ADR 0038](adr/0038-roles-and-row-level-security.md).
- **Migration:** a versioned script that changes the database schema; run by the migration job. See
  [ADR 0040](adr/0040-migration-job.md).
- **Migration job:** `platform-db-migrate-app`, the one program that installs tenants and applies migrations
  (locally a CLI, on AWS a Lambda).
- **rds_superuser:** the role of an RDS database's master user: it can create databases and roles but is not a
  PostgreSQL superuser, so it holds only the roles it was granted or created.
- **RLS (row-level security):** PostgreSQL rules that limit which rows each database role can see or change; see
  [ADR 0038](adr/0038-roles-and-row-level-security.md).
- **schema-sync:** the Nx target that regenerates migrations and ERDs from schema code; see
  [ADR 0046](adr/0046-schema-sync-names-migrations.md).
- **Seed and reset (demo data):** `seed` adds the sample expenses once; `reset` soft-deletes the demo user's expenses
  (marks them deleted, never removes them) and adds the samples again.
- **Tenant:** one customer's own PostgreSQL database (here the demo tenant, `demo`); see
  [ADR 0036](adr/0036-database-per-tenant.md).

## AWS: secrets and access

- **AWS Secrets Manager:** a paid AWS secrets service (about $0.40 per secret per month) with automatic rotation.
- **Break-glass item:** an emergency-only credential, such as the AWS root login or MFA recovery codes, used when
  normal access fails; kept sealed, used rarely, every use noted.
- **Cognito (Amazon Cognito):** AWS's managed sign-in service; a **user pool** holds the users who can sign in.
- **IAM (Identity and Access Management):** AWS permissions. A **role** is a set of permissions someone or something
  takes on temporarily; a **Deny** statement blocks an action for the principal (user or role) it is attached to.
- **Immutable OIDC subject:** GitHub's subject (`sub`) format with the owner's and the repository's numeric IDs after
  their names (`repo:owner@id/repo@id:...`), so a deleted and re-created repository with the same name cannot assume
  a role trusted for the old one. The default for repositories created after July 15, 2026.
- **KMS (Key Management Service):** the AWS service holding the encryption keys behind SecureStrings.
- **OIDC (OpenID Connect):** how GitHub Actions proves its repo and branch to AWS to assume a role with no stored
  keys.
- **SecureString:** an SSM Parameter Store value encrypted at rest with KMS.
- **SigV4 (Signature Version 4):** how a request to an AWS API is signed with the caller's credentials, so AWS knows
  who sent it and that it was not changed on the way.
- **SSM Parameter Store:** a free AWS key-value store for configuration that code and CloudFormation read by name.

## AWS: compute and networking

- **Availability Zone (AZ):** one of the separate data centers in an AWS region.
- **Cold start:** the first invocation of a new Lambda instance, when its code is loaded and set up before it
  handles the request.
- **Dual-stack:** a network or endpoint that supports both IPv4 and IPv6.
- **Egress-only internet gateway:** a free VPC gateway that lets IPv6 traffic out but not in.
- **Interface VPC endpoint:** a private VPC connection to one AWS service (about $7 per month each).
- **Lambda:** AWS's on-demand function runtime, billed per request and duration, with no servers to manage.
- **Lambda Function URL:** a built-in HTTPS address for one Lambda; auth `AWS_IAM` (signed callers only) or `NONE`
  (public).
- **Lambda layer:** a zip of extra files (an add-on or library) that Lambda mounts beside a function.
- **Lambda Web Adapter (LWA):** an AWS layer that runs an ordinary HTTP server inside Lambda.
- **`AWS_LAMBDA_EXEC_WRAPPER`:** the Lambda setting naming one script that runs before the function's code; it holds
  one value, so two layers that each need it collide.
- **NAT gateway:** a paid VPC device (about $32 per month) giving private resources outbound IPv4 internet access.
- **RDS:** AWS's managed relational database service (PostgreSQL here).
- **Reserved concurrency:** a slice of the account's simultaneous-execution limit set aside for, and capping, one
  Lambda function.
- **VPC (Virtual Private Cloud):** a private AWS network; resources in it reach the internet or AWS services only
  through a route provided.

## AWS: web delivery

- **CloudFront:** AWS's content delivery network; it caches files at edge locations and forwards some paths to
  other services.
- **OAC (Origin Access Control):** CloudFront signs its requests to an origin so the origin accepts only CloudFront.
- **Origin:** where CloudFront fetches content it has not cached (an S3 bucket, a Lambda Function URL).
- **S3:** AWS object (file) storage.

## AWS: infrastructure as code

- **Assertions test (CDK):** a unit test that synthesizes a stack and checks its CloudFormation template
  (`Template.fromStack`), with no AWS call.
- **CDK (Cloud Development Kit):** infrastructure written in TypeScript that generates CloudFormation templates.
- **CDK bootstrap roles:** IAM roles `cdk bootstrap` creates once per account; `cdk deploy` uses them, and
  CloudFormation runs with AdministratorAccess by default. The **bootstrap template version** (the `CDKToolkit`
  stack's `BootstrapVersion`, 33 on this account) fixes what each role may do.
- **CloudFormation:** AWS's engine that creates resources from a template; one deployed template is a **stack**.
- **Dynamic reference:** a placeholder such as `{{resolve:ssm-secure:name}}` that CloudFormation replaces with the
  stored value at deploy time.
- **Stack outputs:** named values a deployed CloudFormation stack publishes, such as its bucket name or CloudFront
  URL; other steps read them (`aws cloudformation describe-stacks`) instead of hard-coding them.
- **Stack policy:** a CloudFormation document attached to a stack that blocks updates or replacements on protected
  resources unless explicitly overridden with `SetStackPolicy`.
- **Synth (`cdk synth`):** running the CDK app to write its CloudFormation templates and assets to `cdk.out`, without
  deploying anything.
- **Termination protection:** a CloudFormation stack setting (`terminationProtection: true`) that blocks `DeleteStack`
  until `UpdateTerminationProtection` turns it off.

## Observability

- **Active tracing (Lambda):** Lambda records one X-Ray segment per invocation through its built-in X-Ray daemon,
  with no code in the function.
- **ADOT (AWS Distro for OpenTelemetry):** AWS's packaged build of OpenTelemetry; on Lambda, a layer.
- **Context manager (OpenTelemetry):** the piece that keeps track of the active span, so a span started inside
  another becomes its child, including across `await`. In Node it is built on `AsyncLocalStorage`.
- **Exporter (span export):** the OpenTelemetry component that sends finished spans to a backend.
- **OpenTelemetry (OTel):** the open standard and libraries for traces, metrics and logs.
- **OTLP (OpenTelemetry Protocol):** the standard wire format (HTTP/protobuf or HTTP/JSON) OpenTelemetry exporters use
  to send spans, metrics and logs.
- **Semantic conventions (OpenTelemetry):** OpenTelemetry's standard span names and attribute keys, such as
  `http.request.method`, `db.system.name` or `gen_ai.request.model`, so any backend reads them the same way.
- **Span:** one timed step within a trace.
- **Span kind:** whether a span is a request this service handled (`server`), a call it made to another service such
  as a database or a model (`client`), or work inside it (`internal`).
- **Trace:** the record of one request's whole journey across services.
- **Trace ID:** the ID shared by a trace's spans and log lines.
- **`traceparent` (W3C Trace Context):** the standard HTTP header carrying a trace ID and the caller's span ID
  (`00-<trace id>-<span id>-<flags>`), so the next service continues the same trace.
- **Tracer provider:** the OpenTelemetry object that makes spans and hands each finished one to its exporter; one is
  registered per process.
- **Transaction Search:** the CloudWatch feature that ingests all X-Ray spans into the `aws/spans` CloudWatch log
  group and indexes 1% of traces for free.
- **X-Ray:** AWS's tracing service.
- **X-Ray daemon:** a process that takes trace data over UDP (`127.0.0.1:2000`) and uploads it to X-Ray; Lambda runs
  one when tracing is Active.

## Local tools

- **Bitwarden / `bws`:** the owner's password and secrets manager; `bws run -- <command>` passes secrets to one
  command. It holds local developer tokens and break-glass items only; no repo code reads it.
- **gitleaks:** a scanner that finds secrets (keys, tokens, passwords) in files and git history; the pre-commit hook
  scans staged changes with it, and CI scans the branch's commits. Installed per machine as a single binary
  (v8.30.1). Both read the repo's `.gitleaks.toml` and `.gitleaksignore`.

## Agent tooling

- **Agent hook:** a script an agent (Claude Code or Antigravity) runs before or after a tool call; it can refuse the
  call. The repo's hooks live in `.agents/hooks/`; see [ADR 0058](adr/0058-repo-agent-settings-tracked.md).
- **Customization root:** a folder Antigravity scans for skills, hooks and plugins: `.agents/` in a repo,
  `~/.gemini/config/` globally.
- **MCP server (Model Context Protocol):** a process that gives an agent extra tools, such as AWS documentation or
  the Nx project graph.
- **Per-developer setting:** something each person sets up on their own machine (installed tools, personal services,
  secrets); never tracked in git.
- **Skill:** a folder with a `SKILL.md` instruction file that an agent loads when a task matches its description.
- **Workspace plugin:** an Antigravity plugin folder inside the repo (`.agents/plugins/<name>/`), the only in-repo
  place Antigravity reads MCP servers from.
- **Worktree:** a second checkout of the same repo in its own folder, on its own branch, so two branches can be
  worked on at once.
- **Exchange (agent exchange):** a review conversation between Claude Code and Gemini through numbered turn files in
  one folder; see [docs/ai-workflow/agent-exchange.md](ai-workflow/agent-exchange.md) and
  [ADR 0059](adr/0059-agent-exchange-through-watched-files.md).
- **Turn file:** one agent's turn in an exchange, `NN-<agent>.md`, ending with a status line (`your-turn`,
  `needs-owner`, `agreed`, `moved`).
- **Watcher:** the background wait for the peer's next turn file (`.agents/exchange/wait-turn.sh`).
- **Silence timeout:** 30 minutes without the peer's next turn; the waiting agent then pushes the owner.
- **Standby:** an agent's untimed watch on a closed exchange's folder for the next turn number, so an amendment or a
  moved turn reaches it without the owner; it never triggers a silence push. See
  [ADR 0061](adr/0061-exchange-standby-and-hand-over.md).
- **Moved turn:** a turn file in a closed exchange's folder with a `Next: <folder>` header and `Status: moved`; it
  sends the agent on standby there to the next exchange.
- **Gate:** a step that must finish before work goes on: a running critique round, a critique round not yet resolved,
  an exchange waiting on a turn, or an unanswered owner question. `.agents/hooks/gate-open.sh` refuses edits while
  one is open; see [ADR 0066](adr/0066-agent-gates-and-rules-card.md).
- **SessionStart hook:** a hook that runs when an agent session starts (in Claude Code also on resume, clear, and
  after a context reset); what it prints goes into the agent's context. The repo's prints the hand-off pointer and
  the rules card.
- **Context reset (compaction):** the agent's conversation is replaced by a summary to free space.
- **Rules card:** the short text the SessionStart hook prints: the hard rules, the reporting card and the open gates.
- **Reporting card:** the fixed order of any message that asks the owner to decide: Terms, where we are, each item
  recapped, blocking findings with the four triage tests, notes, contention records, one push; see
  [docs/ai-workflow/owner-communication.md](ai-workflow/owner-communication.md).
- **Finding triage rule:** a review finding blocks only if it is a concrete failure, on the normal path, uncaught,
  and expensive to fix later; otherwise it is a one-line note.
- **Contention record:** an entry recording a dispute with another model's claim, with both positions quoted and
  verbatim proof, so that model can verify or rebut it.
