# Metadusk Identity edge and gateway abuse-control design

**Status: Required production design; not deployed or configured.** This document does not authorize AWS, Cloudflare, DNS, IAM, firewall, route, binding or deployment changes.

## Security objective

Protect the stateless verification API from volumetric abuse, request floods, slow clients and expensive provider fan-out without storing identity evidence or creating a durable identity-data path.

## Required layers

### 1. Public edge controls

Before forwarding requests to the service:

- Apply coarse IP/network rate limits to the verification POST route and separate, more generous limits to health/catalogue GET routes.
- Reject malformed HTTP framing, oversized declared content lengths, invalid content types and excessive header counts.
- Enforce connection, header and body-read timeouts and a maximum request body of 14 MiB.
- Apply connection caps and upstream origin protection so direct origin access cannot bypass the edge.
- Do not log request bodies, bearer tokens, document content, biometrics or identity references.

Cloudflare edge controls or AWS WAF/API gateway controls may be evaluated for this layer. Select and configure the actual control only after reviewing current account architecture, data handling, rule semantics, cost and an approved change plan. Do not use Render.

### 2. Authenticated tenant controls

After OIDC validation and signed-claim authorization:

- Apply per-tenant request quotas and concurrency limits using only the validated tenant claim, never a caller-supplied header or JSON field.
- Bound concurrent provider operations per tenant and globally.
- Bound provider connection pools, request timeouts and response sizes.
- Use backpressure and safe 429/503 responses rather than unbounded in-memory queues.
- Keep counters bounded and short-lived. Do not store request bodies, evidence, tokens, customer identifiers or provider payloads in quota state.
- The current in-process controls are defense-in-depth only: a 60 requests per 60 seconds fixed-window tenant limiter (at most 10,000 tenant entries), plus an in-flight execution limiter (32 process-wide and two per tenant by default). Both are process-local, reset on restart and do not coordinate across replicas. They are not distributed quotas or fleet-wide concurrency controls.

A multi-instance tenant-wide quota and fleet-wide concurrency ceiling are still release blockers. The chosen gateway must enforce them using authenticated tenant context or an equivalent trusted identity signal. It must not trust a client-supplied tenant header. The design must be reviewed to ensure counters are transient operational metadata and do not become a durable identity or verification record.

### Code-level shared-control boundary

The verification service now exposes an injected `DistributedAbuseControl` contract (`apps/verification/src/distributed-abuse-control.ts`) with two operations:

- `consumeRequest(tenantId, productId)`: an atomic shared rate-limit decision returning a bounded retry delay.
- `acquireExecution(tenantId, productId)`: an atomic global/per-tenant concurrency reservation returning a lease with idempotent release.

The HTTP route derives the keys only from the validated signed token, applies the distributed request decision, acquires a lease before reading evidence, and releases it on all completed/error paths. Distributed-store errors fail closed with 503; denial returns 429. In production, the route returns 503 unless a shared control implementation is injected. Process-local rate and concurrency controls remain in place as a second defensive layer.

This is an interface and enforcement seam—not a deployed distributed counter. The repository now includes a Cloudflare Durable Object backend and signed Node adapter in `apps/verification/src/cloudflare-abuse-control*.ts`. It provides atomic 60/minute tenant/product windows, 32 global / two per-tenant leases, replay-protected HMAC requests, hashed tenant keys and alarm-based lease recovery. It is implemented but not deployed/configured; account/zone selection, secrets, Worker binding, load tests and owner approval remain required. Cloudflare edge rules may provide IP/route throttling, while tenant claims require trusted JWT validation and atomic shared state or a suitable gateway design. AWS gateway/WAF counters are also not automatically equivalent to authenticated tenant claims or a global concurrency lease. Do not treat either provider's default IP limits as fulfilling tenant/global limits. The backing adapter must document atomicity, TTL/lease recovery, failover behavior, clock semantics, eviction and privacy retention before activation.

### 3. Provider execution limits

- Require each provider adapter to have explicit per-call timeout and maximum response size.
- Enforce a global concurrency ceiling so one provider cannot exhaust the service process.
- Avoid automatic retries for identity submissions unless a provider contract explicitly defines safe duplicate semantics.
- On provider timeout or overload, return a generic provider-unavailable response; do not report an identity mismatch.
- Do not introduce durable queues, dead-letter queues, retry stores, result caches or evidence staging buckets.

## Observability without identity-data collection

Permitted aggregate operational signals include request counts by route/status, latency histograms, process saturation, timeout counts, rate-limit counts and provider availability. Keep metric labels low-cardinality.

Never include in logs, traces, metric labels or error reports:

- Authorization headers, JWTs, token claims, API credentials or signing material.
- Request or response bodies, base64 evidence, document bytes or biometric data.
- Subject references, national identifiers, names, dates of birth or customer IDs.
- Raw provider responses, provider lookup references or provider exception messages.

Any tenant-level operational dashboard must not require retaining tenant identity or verification history. Use short-lived counters or non-reversible aggregation only after privacy/security review.

## Release acceptance checklist

- [ ] Edge IP/network rate limits are active and tested against the public endpoint.
- [ ] Origin cannot be reached in a way that bypasses edge controls.
- [ ] Per-tenant authenticated quota is enforced across all service instances.
- [ ] Global and per-tenant concurrency ceilings are enforced.
- [ ] Request/header/body timeouts and body-size limits are tested.
- [ ] Provider timeouts and response-size limits are tested.
- [ ] Load and denial-of-service tests pass using synthetic requests only.
- [ ] Logs/traces/metrics canary tests show no token, evidence or identity leakage.
- [ ] No durable queue, cache, database, object storage or evidence retention path is introduced.
- [ ] Operations and security reviewers approve the configuration and incident thresholds.

Until every item is verified, the platform must not be described as production-ready for public traffic.
