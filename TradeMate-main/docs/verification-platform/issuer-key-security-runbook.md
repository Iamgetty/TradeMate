# Metadusk Identity issuer and signing-key security runbook

**Status:** operational draft. No production issuer is approved or configured by this document.

## Before onboarding an issuer

- Record exact issuer URL, HTTPS origin, audience, JWKS URL, permitted signing algorithm (RS256 only in the current implementation), accepted key types and minimum RSA modulus.
- Obtain issuer owner, security contact, escalation route, key custody statement, rotation cadence, token maximum lifetime and clock-skew policy.
- Verify iss, aud, exp, nbf, iat, kid, algorithm and signed tenant/product/scope claims using independent negative tests.
- Ensure tenant, product and scope claims are granted by an authoritative integrator onboarding process. Never accept caller-supplied tenant or entitlement overrides.
- Confirm TLS certificate validation, redirect rejection, DNS/egress allowlisting and metadata-service protections.
- Store only issuer configuration and public key material in bounded process memory. Never log bearer tokens or JWKS response bodies.

## Routine rotation exercise

1. Use a non-production issuer and synthetic test keys only.
2. Publish a new signing key alongside the current key and confirm both valid keys work during the approved overlap window.
3. Sign a synthetic test token with the new key; confirm validation and expected audience/tenant/product/scope.
4. Remove the old key after the approved overlap; confirm new-key tokens continue to work.
5. Confirm old-key behavior matches the documented JWKS cache TTL and issuer propagation window. Do not claim immediate revocation while cached public keys and stateless JWTs remain valid.
6. Capture only test run IDs, non-secret key identifiers, timestamps and pass/fail results. Never retain tokens or personal data.

## Compromise response

1. Declare incident severity with issuer security contact; stop accepting new verification traffic by keeping the production verification gate disabled or disabling the affected route through the approved config release.
2. Ask issuer to revoke/remove the compromised key and publish a replacement under independently verified control.
3. Purge only process-memory JWKS caches through a controlled service restart or approved cache invalidation mechanism; no persistent cache is permitted.
4. Confirm old key removal is visible from the pinned JWKS endpoint and that redirect, stale-cache and duplicate-kid protections still hold.
5. Rotate any potentially exposed client/provider credentials through their approved secret manager; do not place secret values in incident tickets or logs.
6. Run negative tests: compromised key, stale JWKS, unknown kid, issuer outage, wrong audience, wrong issuer, algorithm substitution, expired/not-yet-valid token and malformed claims.
7. Keep production disabled until issuer, security and product owners approve recovery. Document decision and timestamps without storing tokens, identity evidence or verification outcomes.

## Known stateless limitations

- JWT validation does not provide immediate per-token revocation.
- Process-local JWKS cache and in-memory limits reset on process restart.
- No durable nonce registry, replay database or idempotency store is permitted under the accepted no-persistence decision.
- Do not advertise durable replay prevention, fleet-wide rate limits or immediate emergency revocation.

## Exercise record template

Use synthetic issuer keys and tokens. Store no JWTs or identity evidence.

- Exercise date / environment:
- Issuer test endpoint and audience:
- Current and replacement non-secret kid values:
- Overlap duration and cache TTL:
- Positive rotation result:
- Negative test results:
- Observed propagation delay:
- Cache purge/restart result:
- Participants / approver:
- Findings and remediation owner:
- Final go/no-go decision:

## Implemented emergency cache invalidation behavior

The OIDC validator now exposes `invalidateIssuer(issuer)` for an exact allowlisted issuer. It removes that issuer's JWKS cache and unknown-kid cooldown from the current process, permits an immediate fetch of the replacement JWKS, and uses a generation guard so a fetch started before invalidation cannot repopulate the cache with stale keys.

CI includes synthetic tests for:
- rejecting a token signed by a removed key immediately after local invalidation;
- accepting a replacement key after refresh;
- refusing to let an in-flight pre-invalidation JWKS response restore the stale key set;
- refusing invalidation requests for issuers outside the allowlist.

**This is code-level test coverage, not an operational compromise exercise.** The method is process-local and is not exposed as a public HTTP endpoint. During a real compromise, all verifier processes must still be restarted or individually invalidated through a controlled internal mechanism. There is no fleet-wide revocation channel or persistent revocation state under the strict no-persistence decision.
