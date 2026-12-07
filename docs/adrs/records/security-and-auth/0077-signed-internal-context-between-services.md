# 0077. A signed internal context between the chat and data services: HMAC headers checked before any tool runs

- Status: Accepted (2026-11-19: built in spec 012, Phases 2, 3 and 7); item 6 amended by
  [0089](0089-secrets-off-the-file-system.md) (the key is read through the secret source, named by
  `INTERNAL_CONTEXT_CURRENT_SECRET`); amended 2026-11-24 (the payload carries the acting user's role key, spec 014)
- Date: 2026-11-13
- Source: spec 012 research R2 (`specs/012-agent-chat-mcp/research.md` 44-47); FR-016, SC-006;
  `contracts/mcp-server.md` 8-13; `contracts/threat-model.md` 11; built in Phase 2 (`aeaccce`, signing and
  checking), Phase 3 (`43fbb52`, the chat service's signing `fetch` and the data service's check) and Phase 7
  (`dd36341`, more than one accepted key); key slots and rotation in
  [ADR 0068](../cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) item 5

## Terms

- **Signed internal context, MCP, `traceparent`, RLS (row-level security), Lambda Function URL:** see the
  [glossary](../../../glossary.md).
- **`AWS_IAM` auth (Function URL):** only a caller allowed to invoke the function may call it
  ([ADR 0068](../cloud-and-delivery/0068-chat-in-the-vpc-with-bedrock-and-x-ray-endpoints.md) Terms).
- **HMAC-SHA256:** a keyed hash: only a holder of the key can make the value that matches a message.
- **Nonce:** a value used once; here a random id per request.
- **Replay cache:** the nonces the data service has seen within the time window; a nonce seen again is refused.
- **Body hash:** the SHA-256 of a request's exact body bytes.
- **Constant-time comparison (`timingSafeEqual`):** comparing two values in a time that does not depend on where they
  differ, so the time taken gives nothing away about the signature.
- **base64url:** a text encoding of bytes that is safe in a header or URL.
- **JWT, JWKS:** a signed token format, and a published set of the keys that check it.
- **Role key:** the short text name of a user's role, a row of `iam.roles`; what each role may do in a domain is
  declared in that domain's schema ([ADR 0090](../data-governance-and-audit/0090-roles-declared-in-the-schema-dsl.md)).

## Context

The data service reads one user's rows as `fin_rdr_lgn` under row-level security, and which user comes from its
caller. The model must never choose it (`contracts/threat-model.md` 11). A plain `x-owner-id` header would let any
caller that reaches the MCP port act as another user (research R2 46). Both services run in one deployment; on AWS
only the chat service's role may call the data service's Function URL (ADR 0068 item 3).

## Decision

1. **Two headers on every `/mcp` request.** `x-capstone-context` is base64url JSON
   `{ userId, role, traceparent, ts, nonce, method, path, bodyHash }`; `x-capstone-sig` is the hex HMAC-SHA256 of that
   header under the shared key (`libs/platform/shared/iam-data/src/internal-context.ts` 9-10, 20-28, 81-88).
2. **The chat service signs each request from its MCP transport's `fetch`** (`signingFetch`,
   `apps/platform/chat/app/src/agent/data-tools.ts` 38-51): its method, URL path and exact text body, for the turn's
   user and trace. The user travels only in the signed context, never as a tool argument (data-tools.ts 26).
3. **The data service checks it before any tool or query** (`mcpRoute`, `apps/platform/data-mcp/app/src/mcp-route.ts`
   73-95; `verifyInternalContext`, internal-context.ts 145-169), in this order:
   - both headers are there;
   - the signature matches, compared in constant time against every accepted key;
   - the payload has its shape;
   - `ts` is within 60 s of the service's clock, either way (`CONTEXT_WINDOW_MS`);
   - method, path and body hash match the request;
   - last the nonce, so a refused request never uses one up.
4. **A bounded replay cache.** Each nonce is kept until its own `ts` plus the window. One seen again is refused, and a
   cache holding 10,000 live nonces refuses new ones rather than drop one that could then be replayed
   (internal-context.ts 98-117).
5. **`401` or `403`, with the reason only.** A missing header or a bad signature is `401`; a malformed, expired,
   mismatched or replayed context, or a full cache, is `403` (internal-context.ts 54-62). The service logs and returns
   the reason, never a header (mcp-route.ts 89-94).
6. **The key** is a file of at least 32 bytes (`INTERNAL_CONTEXT_SECRET_FILE`, internal-context.ts 13-14, 171-177;
   [ADR 0043](0043-secrets-injected-as-files.md)). The check takes a list of keys so the key can rotate; the slots
   (`current`, `previous`) and the rotation order are ADR 0068 item 5.
7. **The signed trace is the one used.** The data service's spans and rows take the signed `traceparent`, not the
   plain header, which anyone could set (mcp-route.ts 101-103).

## Consequences

- A caller without the key cannot read as any user. A captured request cannot be changed, and the same process
  refuses it a second time. The data service's red-team suite sends missing, tampered and expired contexts and sees
  each refused before any database use (`apps/platform/data-mcp/app/tests/functional/red-team.test.ts` 112-132).
- The signature covers the exact body, so the chat service refuses to send any MCP body that is not text
  (data-tools.ts 42-43).
- The two services' clocks must agree within 60 s.
- The replay cache lives in each process's memory (internal-context.ts 107), so each data-mcp instance on AWS keeps
  its own; the `AWS_IAM` Function URL means only the chat service's role can send a request at all (ADR 0068 item 3).

## Alternatives considered

From research R2 45-47:

- **A plain `x-owner-id` header** (#91 comment 1): any caller that reaches the MCP port could pose as another user.
- **A full JWT with a JWKS key server per internal hop:** more than calls inside one deployment need. HMAC-SHA256
  with a key file and rotation is simple, fast and testable, with no key server.
