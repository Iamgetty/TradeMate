# Cloudflare abuse-control deployment decision

**Status: NOT APPROVED — Option A (strict no-persistence) is the accepted product decision.** This document does not authorize infrastructure, account, DNS, secret, binding, route, plan or deployment changes.

## Decision

Metadusk Identity will not use a shared persistent abuse-control backend. Databases, SQLite-backed Durable Objects, persistent rate counters, nonce registries, concurrency leases, caches and durable queues are prohibited. The shared-abuse-control interface has been removed from the verification service.

A recursive inspection of the current PR branch found no Metadusk Durable Object implementation, Wrangler manifest or Worker binding. The Cloudflare account preflight found no Metadusk Durable Object namespace. No Metadusk abuse-control Worker is deployed.

## Runtime behavior

- The service retains bounded process-local rate and concurrency controls as defense-in-depth.
- Those controls reset on process restart and are not shared across instances.
- They do not provide fleet-wide quotas, cross-instance concurrency caps or durable replay prevention.
- Production verification POST requests now return HTTP 503 with `verification_disabled_by_no_persistence_policy`, regardless of whether a runtime or test-only shared-control object is supplied.
- Health and read-only product catalogue endpoints remain available.
- Do not configure a shared backend or override this production gate.

## Cloudflare boundary

Cloudflare may remain part of the wider TradeMate edge architecture, but no Metadusk-specific rate-limit rule, Worker, Durable Object, binding, secret, DNS record, paid plan or deployment is authorized by this decision.

Any future proposal involving vendor-managed counters, request retention or other shared operational state requires a new explicit product-owner decision and privacy/security review. It must not be introduced as a supposedly stateless implementation.

## Release posture

Metadusk Identity is not production-ready for live verification. Keep verification execution disabled until a reviewed approach is approved that preserves the no-persistence promise, or the product owner explicitly changes that promise. Do not silently weaken the policy to enable launch.
