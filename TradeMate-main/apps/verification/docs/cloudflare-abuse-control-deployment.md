# Cloudflare distributed abuse-control deployment

**Status: configuration prepared; not deployed.** This document is an operational handoff, not authorization to create a Worker, Durable Object namespace, secret, route, DNS record or production deployment.

## Manifest

The service-local `wrangler.jsonc` is the source of truth for the Worker:

- Worker name: `metadusk-abuse-control`
- Entry point: `src/cloudflare-abuse-control-worker.ts`
- Durable Object binding: `ABUSE_CONTROL`
- Exported class: `MetaduskAbuseControlDurableObject`
- Storage lifecycle: SQLite-backed Durable Object, created by the explicit `v1` `new_sqlite_classes` migration
- Worker development URL enabled; preview URLs and observability disabled
- No account ID, custom domain, route, secret or environment-specific value is committed

The binding and exported class names must remain identical. The manifest does not create the Durable Object namespace until an authorized deployment applies it.

## Live Cloudflare inventory — 30 November 2026



A read-only account inventory found the existing TradeMate and other account Workers, but no `metadusk-abuse-control` Worker and no Durable Object namespaces. Therefore the Metadusk Worker, SQLite namespace/migration and HMAC secret are not deployed or configured. This is confirmed absence in the connected Cloudflare account, not an inference from repository state.



The Node server integration is now wired: when an approved runtime is injected, `createVerificationServer()` resolves `METADUSK_CF_ABUSE_CONTROL_URL` and `METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET` into the shared Cloudflare adapter unless an adapter is explicitly injected. A partial endpoint/secret pair fails during startup. An unconfigured runtime remains intentionally inert and returns 503 for verification requests; health/catalogue endpoints remain available for CI smoke tests.



Do not add a public hostname, create a Durable Object namespace, set secrets or deploy the Worker until the approvals below are recorded.

## Required approvals before deployment

1. Approve the target Cloudflare account and Worker name.
2. Decide whether the public `workers.dev` hostname is acceptable or whether a controlled custom hostname and origin restrictions are required.
3. Approve the source-origin restriction strategy for calls from the Metadusk service.
4. Generate a high-entropy HMAC secret (32–512 characters) and provision the exact same value into the Worker and the Node service through their respective secret managers.
5. Approve the Durable Object SQLite namespace creation and its operational/storage cost.
6. Confirm the Cloudflare Worker region/placement and availability expectations, then run multi-instance concurrency, timeout, failure and lease-expiry tests.

Do not put the HMAC secret, account ID, service endpoint or any credential in this repository.

## Authorized deployment sequence

Only after the approvals above and explicit deployment authorization:

1. Authenticate Wrangler to the approved Cloudflare account.
2. From `TradeMate-main/apps/verification`, provision the Worker secret:
   `npx wrangler secret put METADUSK_ABUSE_HMAC_SECRET`
3. Validate the generated upload without publishing:
   `npx wrangler deploy --dry-run`
4. Review the exact Worker and Durable Object binding/migration output.
5. Deploy only to the approved environment:
   `npx wrangler deploy`
6. Configure the Metadusk API runtime with:
   - `METADUSK_CF_ABUSE_CONTROL_URL`: the approved HTTPS Worker origin, without a path
   - `METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET`: the same secret provisioned to the Worker
7. Restart/release the API only under its separate deployment approval and verify fail-closed behavior if the Worker is unreachable.

The service adapter rejects non-HTTPS origins, URL paths, malformed decisions and oversized response bodies. Missing or partial Node-side configuration fails closed.

## Verification after an approved deployment

- Confirm an unsigned request is rejected before Durable Object forwarding.
- Confirm a valid signed request reaches the Durable Object.
- Confirm replayed nonces are rejected.
- Confirm tenant/product rate limits and global/per-tenant leases are atomic across independent API instances.
- Confirm lease release and expiry recovery after API termination.
- Confirm rate-key and nonce capacity exhaustion returns a fail-closed service error.
- Confirm Worker and API logs, traces and error reporting contain no HMAC secret, bearer token, tenant identifier, evidence or provider payload.
- Exercise Worker/DO unavailability and timeout paths; the API must not fall back to process-local limits in production.

Until those tests and approvals are complete, production must not be configured to depend on this backend and verification routes must remain disabled.
