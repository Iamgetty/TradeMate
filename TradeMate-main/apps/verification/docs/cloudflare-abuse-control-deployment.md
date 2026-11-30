# Cloudflare abuse-control deployment decision

**Status: NOT APPROVED — persistent Durable Object backend removed.** This project has a strict stateless/no-persistence requirement. The former Durable Object design stored rate counters, nonces and concurrency leases in SQLite-backed persistent storage, which violates that requirement. Its Worker, Node adapter, tests and Wrangler manifest were removed from the feature branch.

Cloudflare may still be evaluated for stateless edge protections such as coarse IP/network rate limiting, TLS, WAF rules and origin restrictions, provided the current account plan, cost, data handling and feature limits are verified and approved. These edge controls alone do **not** implement authenticated tenant-wide quotas or fleet-wide concurrency.

## Current release posture

- No Cloudflare Metadusk Worker or Durable Object is deployed.
- No persistent counter, nonce, lease, database, cache or identity-evidence storage is approved.
- The API production gate requires an injected shared distributed abuse-control backend and fails closed (503) when unavailable.
- The current service-local rate and concurrency limiters are defense-in-depth only. They are per process and cannot guarantee fleet-wide limits.
- There is currently no approved stateless backend satisfying both shared tenant controls and the no-persistence boundary.

## Allowed future investigation

Investigate only designs that can demonstrate shared tenant and global controls without durable state or identity-data retention, or revisit the product boundary only with explicit product-owner approval. Any external gateway must be assessed for whether its counters are transient, their retention semantics, costs, and whether it can enforce authenticated tenant context safely.

Do not create a Worker, Durable Object namespace, database, secret, route, DNS record, paid plan, or deployment as part of this investigation. No deployment commands are authorized by this document.

## Release blockers

Production verification remains disabled until an approved control can enforce tenant rate limits and fleet-wide concurrency without violating stateless requirements, and until the provider, legal/privacy, runtime, security, and qualification gates in the production checklist are completed.
