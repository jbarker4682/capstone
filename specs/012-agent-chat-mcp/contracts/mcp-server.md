# Contract: `platform-data-mcp-app` (MCP Server & Signed Internal Context)

`apps/platform/data-mcp/app` (`platform-data-mcp-app`, `scope:data-mcp type:app runtime:node`). Stateless Streamable HTTP MCP server (`@modelcontextprotocol/sdk` `1.32.1`) exposing read-only dataset tools generated from `finDatasets` (`FR-013`).

## Terms

- **MCP, Streamable HTTP, signed internal context, SigV4, Lambda Function URL, read-only pool, failure fields, shape-only reply, RLS (row-level security):** see [docs/glossary.md](../../../docs/glossary.md).
- **HMAC-SHA256:** a keyed hash: only a holder of the secret key can make or check the signature.
- **Nonce:** a random value sent once, so a copied request is refused.
- **base64url:** base64 text that uses only URL-safe characters.
- **Key rotation:** replacing a key without downtime, while the old one is still accepted for a while (`ADR 0068`).

## Transport & Security

- Endpoint: `POST /mcp` (Streamable HTTP, stateless per request, no MCP session state; `GET`/`DELETE /mcp` return `405`) and `GET /health`.
- **Signed internal context (`FR-016`)**:
  - Headers required on every `/mcp` call:
    - `x-capstone-context`: base64url JSON `{ userId: string, traceparent: string, ts: number, nonce: string, method: string, path: string, bodyHash: string }`
    - `x-capstone-sig`: hex HMAC-SHA256 of `x-capstone-context` computed with `INTERNAL_CONTEXT_SECRET_FILE`. The service also accepts a signature made with the key in `INTERNAL_CONTEXT_PREVIOUS_SECRET_FILE` (optional, unset locally): the key before the last rotation, while both services move to the new one (`ADR 0068` item 5).
  - On AWS (`T032a`, `ADR 0068`), `platform-data-mcp-app` sits behind an `AWS_IAM` Lambda Function URL; `platform-chat-app` also signs outgoing MCP requests with SigV4 (`lambda:InvokeFunctionUrl`) using its Lambda execution role.
  - Verification: constant-time `crypto.timingSafeEqual`; `method`, `path`, and SHA-256 `bodyHash` match the incoming request; `|now - ts| <= 60_000` ms; and `nonce` is checked against a bounded replay cache and rejected if seen. Invalid, missing, expired, or replayed headers return `401` / `403` before any MCP handler or database call runs.
- **Database connection (`T026`)**: Uses `DATABASE_URL` + `FIN_READER_PASSWORD_FILE` with `readOnly: true` (`default_transaction_read_only = on`). It has no write login and no write code.

## Tools Exposed to the Model

| Tool | Input Schema | Behavior |
|---|---|---|
| `describe_datasets` | `{}` | Returns `DatasetMetadata` per dataset: `columns` (names, roles, types, sortable flags, filter operators, units, `constraints`, and per-field `values`) and `actions` (`ActionMetadata[]` referencing columns by `key`, plus programmatic `rules`). |
| `query_dataset` | `DatasetQuery` (validated against `finDatasets`) | Runs `listDataset` inside `withDataContext({ userId, ... })`; caps rows at `TABLE_ROW_LIMIT`; guarantees `ref` on expense rows; returns `ToolResult` (`RowsResult`: `resultId`, `asOf`, `columns`, `rows`, `totalRows`, `nextCursor`) in `structuredContent` and shape/counts-only metadata (`resultId`, `kind`, `dataset`, `columns`, `rowCount`, `totalRows`, `asOf`—no raw row values) in model-facing `reply.content`. |
| `aggregate_dataset` | `SummaryQuery` (validated against `finDatasets`) | Runs `summarizeDataset` inside `withDataContext({ userId, ... })`; returns `SummaryResult` in `structuredContent` and shape/counts-only metadata in model-facing `reply.content`. |

## Failed Data Command Logging (`#91` 2026-11-04)

Every `DatabaseQueryError`, `NotFoundError`, `QueryRefusedError`, or `RequestContextError` caught in `platform-data-mcp-app` (and `platform-chat-app`) is logged inside the active `withRequestContext` / `inSpan` scope with `traceId`, `errorName`, `errorCode`, and `constraintName` only (`failureFields`), never the error message, row values, or passwords (`FR-020`).
