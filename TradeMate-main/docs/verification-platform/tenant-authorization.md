# Metadusk Identity tenant and product authorization boundary

**Status: Stateless authorization design required; persistent tenant/membership/entitlement model is not approved.**

Metadusk Identity must not persist tenant records, tenant administrator memberships, product entitlements, provisioning requests, audit events or API-key records. The former repository-backed authorization and provisioning proposal is superseded by the stateless/no-storage architecture.

Any future request authorization must derive tenant identity, product permissions and scopes from a cryptographically verifiable, short-lived authorization context or another explicitly reviewed stateless mechanism. Caller-supplied tenant IDs, roles, issuer/subject values or entitlement claims must never be trusted without cryptographic validation and an approved issuer/audience policy.

The design must explicitly address:
- Issuer, audience, signature, expiry and allowed signing algorithms.
- Tenant and product binding and exact operation scopes.
- Signing-key custody and rotation.
- Revocation and compromise limitations without a persistent registry.
- Replay and request duplication limitations without durable idempotency.
- How the integrator's backend provisions and protects credentials without exposing them to browsers/mobile clients.

Do not promise immediate key revocation, durable membership lifecycle, persistent entitlement management, durable audit history or replay-safe retries unless a reviewed stateless mechanism supports the claim.

## Superseded prototype code

`tenant-provisioning.ts`, `tenant-admin-membership-lifecycle.ts`, `tenant-admin-authorization.ts`, `platform-admin-authorization.ts`, `authorization.ts`, and the repository-backed HTTP administration routes are exploratory persistence-oriented prototypes. They are not production capabilities and must be removed or isolated from the active service unless redesigned to meet the accepted stateless requirement.

The OIDC JWT validation primitive may be evaluated independently as a stateless cryptographic validation component, but it is not an approved production identity configuration or a complete tenant authorization design.
