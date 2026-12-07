# Contract: Parameterized Infrastructure Coordinates (`tools-infra` + `deploy.yml`)

**Spec:** `specs/015-docs-by-audience`  
**Touch Points:** `tools/infra/src/{names.ts,cdk-app.ts,aws-check.ts,demo-stack.ts,github-oidc-stack.ts,cli.ts,workflow.ts}`, `tools/infra/bin/{bootstrap.js,check-env.js}`, `tools/infra/package.json`, `tools/infra/src/tests/*.unit.ts`, `tools/infra/tests/functional/*.ts`, `.github/workflows/deploy.yml`

---

## Terms

- **Deployment coordinate:** an environment identifier naming the owner's AWS account, Route 53 hosted zone, or custom demo domain (`AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, `AWS_DEMO_ZONE_NAME`); not a credential, but kept out of public output.
- **GitHub environment secret (`secrets.*`):** an encrypted value scoped to the `demo` GitHub Actions environment. GitHub masks secret values in workflow logs; for anything else its docs say: "Mask all sensitive information that is not a GitHub secret by using `::add-mask::VALUE`." ([Using secrets in GitHub Actions](https://docs.github.com/en/actions/security-guides/using-secrets-in-github-actions)). The coordinates were plain environment variables (`vars.*`) before the 2026-12-04 owner decision (`R2-C4`).
- **`::add-mask::`:** the workflow command that makes GitHub print a value as `***` in every later log line of the job.
- **`environment.url`:** a job's deployment URL, which GitHub shows on the repository's Deployments page.
- **Job-level `outputs:`:** values a job passes to other jobs; a masked value cannot be one ("after you mask a value, you won't be able to set that value as an output", [Workflow commands for GitHub Actions](https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions)).
- **SBOM (software bill of materials):** the list of packages the deploy job writes to `dist/reports/sbom.cdx.json`.
- **`cache: false`:** an Nx target setting (`nx.targets.<target>.cache` in a project's `package.json`) that makes Nx run the target every time instead of replaying an earlier cached result.
- **Functional target:** an Nx `functional` target (with its `typecheck-functional` partner), inferred from a project's `package.json` scripts; it runs project-level tests, such as running a `bin/*.js` wrapper as a child process (Constitution Principle III).

---

## 1. Environment Variable Interface

| Environment Variable | Normalization & Required Format | Example (Placeholder) | Local Source | GitHub Actions Source |
|---|---|---|---|---|
| `AWS_DEMO_ACCOUNT_ID` | Trimmed; `/^\d{12}$/` | `123456789012` | Shell profile (`~/.bashrc` / `~/.profile`) | `secrets.AWS_DEMO_ACCOUNT_ID` (`demo` env secret) |
| `AWS_DEMO_ZONE_ID` | Trimmed; `/^Z[A-Z0-9]+$/` | `Z00000000000000000000` | Shell profile (`~/.bashrc` / `~/.profile`) | `secrets.AWS_DEMO_ZONE_ID` (`demo` env secret) |
| `AWS_DEMO_ZONE_NAME` | Trimmed and lowercased; `/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/` | `example.test` | Shell profile (`~/.bashrc` / `~/.profile`) | `secrets.AWS_DEMO_ZONE_NAME` (`demo` env secret) |

**Why secrets (owner decision, 2026-12-04, `R2-C4`):** on the public repository, Actions logs are readable by any signed-in GitHub user ("You must be logged in to a GitHub account to view workflow run information, including for public repositories.", [Using workflow run logs](https://docs.github.com/en/actions/monitoring-and-troubleshooting-workflows/using-workflow-run-logs)), and GitHub masks secrets in those logs, so the account ID (also inside the role ARN) and the demo domain print as `***`.

**`AWS_DEMO_ZONE_NAME` is stored lowercase:** `cdk deploy` prints the `CloudFrontUrl` stack output, which is `DEMO_URL` (`https://<demo-domain>`, built from the lowercased zone name; `research.md` §3), and GitHub masks it through this secret only when the stored value matches the printed one. A mixed-case secret would still pass `check-env`, which lowercases it, but would leave the printed URL unmasked.

---

## 2. TypeScript Module Contract (`tools/infra/src/names.ts`)

Replace hardcoded `ACCOUNT`, `DEMO_ZONE_ID`, `DEMO_ZONE_NAME`, `DEMO_HOST_NAME`, `DEMO_URL`, and `CDN_BUCKET_NAME` constants (and remove the live demo domain comment in `tools/infra/src/demo-stack.ts:234`) with validated reader functions (concrete settings reader; compliant with Constitution Principle VII):

```ts
export interface DemoCoordinates {
  readonly account: string;
  readonly zoneId: string;
  readonly zoneName: string;
  readonly hostName: string;
  readonly demoUrl: string;
  readonly cdnBucketName: string;
}

export function readAccountId(env: NodeJS.ProcessEnv = process.env): string;
export function readDemoCoordinates(env: NodeJS.ProcessEnv = process.env): DemoCoordinates;
export function cdnBucketName(account: string, region?: string): string;
export function demoHostName(zoneName: string): string;
export function demoUrl(zoneName: string): string;
```

### Fail-Fast Error Rules

1. `readAccountId(env)` trims and validates `AWS_DEMO_ACCOUNT_ID` against `/^\d{12}$/`, throwing `Error` naming `AWS_DEMO_ACCOUNT_ID` and expected format if unset or malformed.
2. `readDemoCoordinates(env)` trims `AWS_DEMO_ACCOUNT_ID` and `AWS_DEMO_ZONE_ID`, trims and lowercases `AWS_DEMO_ZONE_NAME`, validates all three together, and throws a single `Error` listing EVERY missing or invalid variable name (never stopping at the first one).
3. `CapstoneGithubOidcStackProps` and `CapstoneDemoStackProps` receive `account` (and for `CapstoneDemoStackProps`: `zoneId`, `zoneName`) explicitly from `cdk-app.ts` (or test fixtures) rather than importing global constants—keeping CDK stack classes pure and unit-testable without mutating `process.env`.
4. `checkAws` (`aws-check.ts`) takes `account: string` as an explicit parameter, while `verifyGuardrails` (`verify-guardrails.ts`) keeps its account-free signature; both `runAwsCheck` and `runVerifyGuardrails` in `cli.ts` call `readAccountId()` (requiring only `AWS_DEMO_ACCOUNT_ID`). `cdk-app.ts` (`synth`, `deploy`, `deploy-oidc`) and `check-env` call `readDemoCoordinates()` (requiring all three).

---

## 3. CLI Wrappers (`tools/infra/bin/bootstrap.js`, `tools/infra/bin/check-env.js`)

Both follow the existing `tools/infra/bin/*.js` entrypoint pattern (plain ESM `.js` files importing `../src/...ts` under Node's native type stripping, matching `tools/infra/bin/aws-check.js` and `bin/verify-guardrails.js`, verified by `lint`, `typecheck`, and `knip`):

- **`bootstrap`** (`tools/infra/package.json`):
  - **Before:** `"bootstrap": "cdk bootstrap aws://<hardcoded-account-id>/us-east-1 --no-version-reporting --no-notices"`
  - **After:** `"bootstrap": "node bin/bootstrap.js"`
  - Calls `readAccountId()` and spawns `cdk bootstrap aws://<account>/us-east-1 --no-version-reporting --no-notices` with inherited stdio, exiting with `cdk`'s exit code (or exit 1 naming `AWS_DEMO_ACCOUNT_ID` if unset/invalid).
- **`check-env`** (`tools/infra/package.json`):
  - `"check-env": "node bin/check-env.js"`
  - Calls `readDemoCoordinates()`, exits 0 silently when valid, or exits 1 printing the combined error message naming every missing/invalid variable among `AWS_DEMO_ACCOUNT_ID`, `AWS_DEMO_ZONE_ID`, and `AWS_DEMO_ZONE_NAME`.
  - The `check-env` target sets `cache: false` (`nx.targets.check-env.cache` in `tools/infra/package.json`), so Nx never replays a cached pass after the environment changes; `synth` (`cache: true`) adds `{ "env": "AWS_DEMO_ACCOUNT_ID" }`, `{ "env": "AWS_DEMO_ZONE_ID" }`, and `{ "env": "AWS_DEMO_ZONE_NAME" }` to its target `inputs` in `tools/infra/package.json`.
- **Functional tests (`T002`, Principle III, `tools-infra:functional`):** new `typecheck-functional` and `functional` scripts in `tools/infra/package.json` run them; they run each wrapper as a child process with placeholder coordinates and assert its exit code and output for valid, missing, and malformed values, and, for `bootstrap`, the exact arguments it passes to `cdk bootstrap` (through a stub, never a real AWS call).

---

## 4. GitHub Actions Workflow Contract (`.github/workflows/deploy.yml`)

In the `deploy` job (plain `environment: demo`, with no `url:`):

```yaml
environment: demo
env:
  AWS_DEMO_ACCOUNT_ID: ${{ secrets.AWS_DEMO_ACCOUNT_ID }}
  AWS_DEMO_ZONE_ID: ${{ secrets.AWS_DEMO_ZONE_ID }}
  AWS_DEMO_ZONE_NAME: ${{ secrets.AWS_DEMO_ZONE_NAME }}
```

Immediately after dependencies are installed and **before** `aws-actions/configure-aws-credentials`:

```yaml
- name: Validate AWS demo coordinates
  run: pnpm nx run tools-infra:check-env
```

Followed by `aws-actions/configure-aws-credentials`:

```yaml
role-to-assume: arn:aws:iam::${{ secrets.AWS_DEMO_ACCOUNT_ID }}:role/capstone-demo-github-deploy
```

`Read the stack outputs` masks each value before writing it to `$GITHUB_OUTPUT`, so `CdnBucketName`, `DistributionId`, and `CloudFrontUrl` (and anything derived from them) print as `***` in every later step of the job:

```bash
echo "::add-mask::$value"
echo "<name>=$value" >> "$GITHUB_OUTPUT"
```

- **No job-level `outputs:` and no `environment.url` (invariant):** a masked value cannot be set as a job output, and `environment.url` published the live demo URL on the public Deployments page. The masked step outputs are read only by later steps of the same `deploy` job, which `$GITHUB_OUTPUT` still serves.
- **SBOM-only upload:** the upload step (today `Upload deploy reports and SBOM`, `path: dist/reports`) uploads only `dist/reports/sbom.cdx.json`. Log masking never touches artifacts, which are downloaded as written by anyone with read access ("Read access to the repository is required to perform these steps.", [Downloading workflow artifacts](https://docs.github.com/en/actions/managing-workflow-runs/downloading-workflow-artifacts)); the smoke test's JUnit and HTML reports and failure traces, which hold the live `CLOUDFRONT_URL`, stay on the runner.
- Zero raw account IDs, zone IDs, or domain names appear in `.github/workflows/deploy.yml`.
- `tools/infra/src/tests/deploy-workflow.unit.ts` asserts that:
  1. `deploy.yml` passes `secrets.AWS_DEMO_ACCOUNT_ID`, `secrets.AWS_DEMO_ZONE_ID`, and `secrets.AWS_DEMO_ZONE_NAME`, and no `vars.AWS_DEMO_*` appears,
  2. `Validate AWS demo coordinates` (`tools-infra:check-env`) appears in the `deploy` job strictly **before** `aws-actions/configure-aws-credentials`,
  3. the `deploy` job's `environment` has no `url` (replacing today's `{ name: 'demo', url: ... }` assertion at `deploy-workflow.unit.ts:85`) and the job has no `outputs:`,
  4. `Read the stack outputs` emits `::add-mask::` for each value before writing it to `$GITHUB_OUTPUT`,
  5. the upload step's `path` is exactly `dist/reports/sbom.cdx.json`, and
  6. zero 12-digit AWS account IDs or domain literals other than placeholders appear in `deploy.yml`, checked over parsed YAML string values (`stringValues` in `workflow.ts`, never regex-scanning raw file text) with generic patterns — no standalone 12-digit token (`(?<![0-9a-zA-Z])\d{12}(?![0-9a-zA-Z])`, ignoring 40-char hex action SHAs), no `http(s)://` URL hosts (empty allow-list `[]`), and no `demo.<label>.<tld>` value — never by embedding the live domain in the test.

---

## 5. Unit Test Isolation (`tools/infra/src/tests/`)

- All unit tests pass placeholder values (`account: '123456789012'`, `zoneId: 'Z00000000000000000000'`, `zoneName: 'example.test'`) directly into stack props or helper functions.
- Dedicated unit tests in `tools/infra/src/tests/names.unit.ts` cover:
  - valid coordinate parsing (including mixed-case `AWS_DEMO_ZONE_NAME` normalized to lowercase) and derived `hostName`, `demoUrl`, `cdnBucketName`,
  - missing single and multiple env vars (all missing names reported in one error),
  - malformed account ID (non-12-digit), malformed zone ID (missing `Z` prefix), and malformed domain name.
- Running `pnpm nx run tools-infra:unit` with an empty environment (`AWS_DEMO_ACCOUNT_ID="" AWS_DEMO_ZONE_ID="" AWS_DEMO_ZONE_NAME=""`) passes 100% of tests.
