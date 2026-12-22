# Metadusk Identity edge and gateway abuse-control design

**Status: Option A accepted; production verification disabled.** This document does not authorize AWS, Cloudflare, DNS, IAM, firewall, route, binding or deployment changes.

## Product decision

Metadusk Identity retains strict no-persistence. Do not introduce shared counters, nonce registries, concurrency leases, databases, SQLite-backed Durable Objects, caches, queues or retained operational records for abuse control.

The previous `DistributedAbuseControl` interface has been removed. There is no production shared-control backend and none may be added under the current decision.

## Permitted process-local defense-in-depth

The service may use bounded in-memory controls within each process:

- Fixed-window tenant request limiting: 60 requests per 60 seconds, with at most 10,000 in-memory tenant entries.
- In-flight execution limiting: 32 process-wide and two per tenant by default.
- Request body/evidence count/byte limits, bounded parser pools and execution deadlines.
- Safe 429/503 responses when a local limit is reached.

These controls reset on process restart, are not coordinated across replicas and do not guarantee fleet-wide quotas, cross-instance concurrency caps or durable replay prevention. Never describe them as distributed or global.

Do not add a durable abuse-event log, counter store, metric-label tenant history, retry queue, dead-letter queue or idempotency/replay table.

## Production release gate

Production verification POST requests return HTTP 503 with code `verification_disabled_by_no_persistence_policy`, even when issuer and coverage configuration are present. The gate runs before token validation or request-body processing. Health and read-only catalogue endpoints remain available.

This is deliberate: without a persistent coordination service, the platform cannot honestly promise shared tenant quotas, fleet-wide concurrency or durable replay prevention. Production must not bypass this gate by injecting an external counter/lease service or changing an environment variable.

## Edge and network boundary

No Metadusk-specific Cloudflare Worker, Durable Object, Wrangler binding, AWS gateway policy or rate-limit rule is approved or deployed by this design. Coarse edge/network protections may be investigated only if they do not retain request content, identity data or operational counters. Vendor-managed counters are state and require a new explicit product-owner decision before use.

TLS, strict request framing, body-size enforcement, connection/header timeouts and origin protection remain desirable security controls, but must be assessed separately and must not be represented as authenticated tenant quotas.

## Operational limitations

- Stateless JWT validation does not provide immediate per-token revocation or durable replay prevention.
- Process-local limits reset on restart and do not coordinate across service instances.
- No persistent tenant-level operational dashboard, abuse history or replay registry is permitted.
- If a required abuse control cannot be enforced without persistence, reject the request or keep production verification disabled.

## Acceptance checklist

- [x] Strict no-persistence decision recorded.
- [x] Shared-abuse-control interface removed from the service.
- [x] Production verification fails closed with a dedicated policy error.
- [x] Process-local rate and concurrency limits remain bounded defense-in-depth.
- [ ] Verify the exact release commit with CI and independent code review.
- [ ] Complete parser isolation, provider, issuer, legal/privacy and engine qualification gates.
- [ ] Obtain separate explicit approval for any future policy change; this document grants none.
