# Quickstart Validation: Agent chat on MCP (Spec 012)

**Branch**: `012-agent-chat-mcp` | **Date**: 2026-11-13

## Terms

- **schema-sync, affected, SSE, A2UI, MCP, Amazon Bedrock, CloudFront, eval set, red-team suite, Transaction Search, Web Vitals event:** see [docs/glossary.md](../../docs/glossary.md).
- **`ModelClient`, `gen_ai` spans:** the one interface both model adapters implement ([contracts/ollama-lib.md](./contracts/ollama-lib.md)); OpenTelemetry spans with the standard model-call attributes ([spec.md](./spec.md) `## Terms`).
- **e2e (end-to-end) suite:** Playwright tests that drive the running services, and for `chat-e2e` the browser too.
- **Functional test:** a Vitest test that runs a service's code against real dependencies such as PostgreSQL.
- **Fake model:** `tools-test-e2e`'s `fake-ollama` server, which answers with scripted replies, so no GPU or AWS is needed.
- **Ollama:** a local server that runs open models; the opt-in real-model check uses it.
- **Testcontainers:** the library that starts a throwaway PostgreSQL container for a test run.
- **`*_PASSWORD_FILE`:** a setting naming the file that holds a login's password (ADR 0043).
- **Registry fixture:** an e2e project's own `fixtures/registry.json`, the registry its test run releases to the test CDN.
- **Stand-in server:** a local server that answers as the real service would, such as a `node:http2` server for Bedrock.

## Prerequisites

- Docker Desktop (for local PostgreSQL and Testcontainers).
- Local secrets generated into gitignored files (`*_PASSWORD_FILE`, `INTERNAL_CONTEXT_SECRET_FILE`) per ADR 0043.
- Optional for live local model check: Ollama running with `qwen3.6:27b`.
- Optional for AWS check: AWS credentials (`capstone-demo`) and `CLOUDFRONT_URL`.

## 1. Schema sync & local database install/seed

```bash
pnpm nx affected -t schema-sync --skip-nx-cache
pnpm nx run platform-db-migrate-app:db-quickstart   # db-up, then db-install, then db-seed
```

Expected: `chat` domain migrations apply cleanly after `iam` and `fin`, and the seed step reports `seeded 60`.

## 2. Automated unit, functional, red-team, & eval checks

```bash
pnpm nx affected -t lint typecheck typecheck-unit unit typecheck-functional functional --skip-nx-cache
```

Expected:
- All `ModelClient` (Ollama, and Bedrock against a `node:http2` stand-in server), `platform-shared-chat-data`, `platform-data-mcp-app`, `platform-chat-app` (SSE, rate-limit `429`, signed internal context, failed-data-command logging), `chat-page`, and `runtime-agnostic-chat-contracts` tests pass.
- Red-team prompt-injection suite and versioned AI eval trajectory suite pass 100%.

## 3. End-to-end verification (fake model, no GPU/AWS needed)

```bash
pnpm nx run platform-chat-e2e:e2e --skip-nx-cache
pnpm nx run platform-data-mcp-e2e:e2e --skip-nx-cache
pnpm nx run chat-e2e:e2e --skip-nx-cache
```

Expected:
- Runs twice consecutively with zero manual cleanup.
- Uses `*_PASSWORD_FILE` secrets (no password in `DATABASE_URL` or logs) and the registry fixture's `config` (`T014`), which `e2e-deploy` releases.
- Verifies SSE progress → validated A2UI `DataTable`/`Card`/`Form`, `addExpense` live sync, and `Refresh` + table edit-history inspection.
- Browser-to-API-to-MCP trace propagation is not an e2e check: the functional `SC-008` tests in step 2 prove it (`trace-correlation.test.ts` in `platform-chat-app` and `platform-data-mcp-app`).

## 4. Opt-in real-model verification (Ollama)

```bash
pnpm nx run chat-e2e:e2e-real --skip-nx-cache
```

Expected: Representative expense prompts render valid catalog components grounded in the seeded database. The real config sets the provider to `ollama`; `OLLAMA_HOST` and `OLLAMA_MODEL` choose the model.

## 5. AWS hosted demo check (post-deploy)

- Confirm `platform-chat-app` invokes Amazon Bedrock (`MODEL_PROVIDER=bedrock`) behind `ModelClient` and CloudWatch Transaction Search (`aws/spans`) shows connected browser Web Vitals/turn spans → `platform-chat-app` → `gen_ai` span → `platform-data-mcp-app` → PostgreSQL SQL spans under one `traceId`.
