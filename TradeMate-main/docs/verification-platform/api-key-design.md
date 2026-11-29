# Metadusk Identity authentication and credential boundary

**Status: Stateless design required; the former persistent API-key registry proposal is not approved.**

The previous `vfy_live_` API-key primitive creates a verifier intended for persistent storage. That design is incompatible with Metadusk Identity's accepted no-storage requirement and must not be wired into production routes.

Metadusk Identity must not persist API keys, key verifiers, tenant records, entitlements, revocation lists or audit records. Do not introduce a database or other durable registry to support authentication.

A stateless credential proposal must be designed and reviewed before implementation. It must specify:
- Cryptographic verification without a persistent lookup.
- Issuer and tenant binding, allowed product/scope claims, audience and expiry.
- Signing-key custody, rotation and compromise response.
- The exact limitations for immediate revocation, replay prevention and historical audit.
- How integrator secrets remain exclusively on the integrator's backend.

Do not claim immediate revocation, durable replay protection or per-key usage history unless a reviewed stateless mechanism actually provides it. Prefer short-lived credentials where appropriate, but do not select a signing scheme or claim production readiness without a threat-model review.

Never store an integration secret in `.metadusk-identityrc.json`, source control, logs, analytics or error messages. A local CLI product selection is not proof of entitlement.

The former `verification:create` scope catalogue may inform a future stateless token claim design, but its presence does not authorize the current persistent key lifecycle implementation.
