# Architecture decision: abuse controls under the no-persistence rule

**Status:** Accepted — Option A selected by product owner  
**Date:** 2026-11-30  
**Scope:** Metadusk Identity request quotas, replay controls and concurrency limits

## Context

Metadusk Identity's product constraint prohibits persistence: no database, object storage, cache, durable queue, audit store, or other retained operational state. Identity evidence and provider responses must remain transient.

The service currently has process-local rate and concurrency guards and a shared-abuse-control interface. The PR also contains a Cloudflare Durable Object implementation and Wrangler binding that use SQLite-backed Durable Object storage.

A fleet-wide quota or concurrency lease requires a shared, mutable coordination point. A replay nonce registry also requires remembering previously seen nonces for at least the replay window. Those functions cannot be implemented reliably across independent instances using only per-process volatile memory.

## Decision boundary

The Cloudflare Durable Object SQLite implementation is **not approved for deployment** under the current no-persistence requirement. Its contents are operational metadata rather than identity evidence, but that distinction does not make SQLite non-persistent.

Do not create a Durable Object namespace, deploy the Worker, provision its HMAC secret, add production bindings, or enable the production verification route until an explicit architecture decision is recorded.

## Viable choices

### Option A — retain strict no-persistence

- Remove the requirement for a distributed counter/lease backend from the production architecture.
- Keep bounded process-local limits as defense-in-depth.
- Do not claim fleet-wide quotas, cross-instance concurrency caps, or durable replay prevention.
- Either operate a deliberately single-instance service with documented restart/reset characteristics, or keep verification disabled where that limitation is unacceptable.
- Put coarse network protection in front of the service only if its state/retention model is separately reviewed and explicitly accepted; a vendor-managed rate-limit feature must not be described as stateless merely because Metadusk does not own its storage.

### Option B — explicitly amend the no-persistence policy for operational control state

- Permit only narrowly scoped, short-lived operational counters, nonce markers and concurrency leases.
- Keep all identity evidence, government identifiers, biometrics, provider payloads, verification outcomes and user-level records out of that state.
- Define exact fields, TTLs, maximum cardinality, deletion/expiry behavior, region, access controls, threat model and vendor retention before implementation.
- Obtain owner, legal/privacy and security approval before deploying any stateful backend.
- Reassess Cloudflare Durable Objects and their SQLite storage, account plan/charges, backup/export semantics, alarms and failure behavior against the approved policy.

## Accepted decision — Option A

The product owner selected **Option A: retain strict no-persistence** on 2026-11-30.

Consequences:

- No database, object store, cache, durable queue, SQLite-backed Durable Object storage, persistent counters, nonce registry or concurrency lease store may be introduced for abuse controls.
- Keep bounded process-local rate and concurrency controls as defense-in-depth. Document that these controls reset on process restart and are not fleet-wide.
- Do not claim authenticated tenant quotas, cross-instance concurrency caps or durable replay prevention.
- Stateless JWT validation does not provide immediate token revocation or durable replay prevention; communicate that limitation to integrators.
- Production verification remains fail-closed/disabled until the product has a reviewed, no-persistence-compatible deployment and abuse-control posture. If a required control cannot be enforced, reject the request or keep the route disabled rather than silently bypassing it.
- The existing Cloudflare Worker/SQLite-backed Durable Object implementation remains unapproved prototype code and must not be deployed or configured.
- Any future proposal to relax no-persistence requires a new explicit product-owner decision plus legal/privacy and security review; this ADR does not grant that permission.

## Acceptance tests after a decision

- prove the selected architecture's documented guarantees under multiple service instances;
- test process restart, Worker/coordination outage, timeout, capacity exhaustion and partial failure;
- prove fail-closed behavior for any required control that cannot be enforced;
- inspect all stored fields and expiry behavior if Option B is selected;
- run a security review and cost/plan preflight before any deployment.

## Current evidence

- The service has bounded process-local rate and concurrency controls.
- The production runtime expects an injected shared control implementation and fails closed if it is absent.
- The proposed Cloudflare Worker/DO is not deployed; the account currently has no Durable Object namespaces.
- No production verification route is enabled.
