# Metadusk Identity production issuer onboarding and key-compromise runbook

**Status: Operational template. Not an issuer approval, live configuration or incident-response attestation.**

This runbook defines the minimum controls required before a trusted OIDC issuer is connected to Metadusk Identity. It does not authorize a deployment, provider activation, infrastructure change or storage of identity evidence.

## 1. Issuer onboarding gate

A production issuer may be added only after the platform owner and security reviewer approve a written record containing:

- Legal issuer/operator name, accountable security contact and incident contact.
- Exact issuer URL, exact audience value and exact JWKS URL.
- Proof that the issuer controls the HTTPS issuer and JWKS endpoints.
- JWKS endpoint ownership, TLS configuration, availability commitments and key-rotation procedure.
- Confirmation that the issuer can issue RS256 JWTs with RSA keys of at least 2048 bits.
- Token lifetime policy, clock synchronization expectations and nbf behavior.
- Signed claim issuance policy for tenant_id, products and scopes.
- Tenant identity proofing, entitlement approval, dual-control grant changes and periodic entitlement review.
- Incident notification, compromised-key response and service-disable escalation contacts.
- Independent review of the issuer's logging and token-handling practices.

The validator uses explicit issuer/audience/JWKS allowlists. It does not perform OIDC discovery, follow redirects or trust arbitrary issuer URLs. Configuration must be supplied out-of-band through an approved deployment process; never accept issuer/JWKS URLs from a request or token claim.

## 2. Token and claim policy

- Use short-lived tokens; target 5–10 minutes where issuer capabilities allow. The implementation currently permits a configured maximum up to one hour; production policy should be materially shorter.
- Use a distinct audience for Metadusk Identity.
- Include exactly the intended tenant, product grants and operation scopes.
- Grant only the minimum required product IDs and scopes.
- Require verification:create for verification submission.
- Do not place identity evidence, national identifiers, customer names, provider data or secrets in JWT claims.
- Do not log, trace, persist or copy bearer tokens into support tickets.
- Do not expose the token to browser/mobile clients. Integrator backends call the API server-to-server.
- Issuer-side signing-key custody must use the issuer's approved hardware-backed or equivalent protected key-management process.

The current stateless design does not provide immediate per-token revocation, durable replay detection, idempotency or an audit history. Do not represent those guarantees as available.

## 3. Planned signing-key rotation

1. Open a change record and obtain security approval for the rotation window.
2. Generate a new RSA signing key under the issuer's approved key-custody process.
3. Publish the new public JWK with a unique kid in the issuer's JWKS while retaining the current key.
4. Verify the JWKS is reachable over the configured HTTPS URL and contains one unambiguous signing key per kid.
5. Issue a synthetic test token signed by the new key and verify it against the production-equivalent validator configuration without submitting identity evidence.
6. Switch the issuer to sign new tokens with the new key.
7. Observe aggregate authentication success/failure metrics; never record bearer tokens or claims containing tenant/customer data.
8. Retain the old public key only for the maximum outstanding token lifetime plus configured clock skew and agreed operational margin.
9. Remove the old public key from JWKS after that overlap period.
10. Record approver, timestamps, key IDs and outcome. Do not record private key material or tokens.

The service caches JWKS data in process memory for a configured TTL (five minutes by default). A key removed from JWKS may remain trusted by an already-running instance until its cached set expires. Planned rotations must account for this. No immediate per-token revocation mechanism exists.

## 4. Suspected or confirmed signing-key compromise

1. Declare an issuer security incident and notify the Metadusk Identity security contact through the agreed channel.
2. Stop issuing tokens with the compromised key immediately.
3. Generate a replacement key using the issuer's approved key-custody process.
4. Remove the compromised public key from JWKS and publish the replacement key.
5. Treat the JWKS cache window as residual exposure: instances may continue to hold the old key until cache expiry. An approved operator may need to invalidate/restart affected service instances under the deployment change process; this runbook does not authorize that action.
6. Disable the affected issuer configuration or verification route if the compromise cannot be contained within the accepted risk window. This requires the authorized incident commander/operator.
7. Reissue short-lived tokens only after the new key and issuer configuration have been independently verified.
8. Review aggregate authentication telemetry for abnormal failure/success patterns. Do not collect tokens, identity evidence or customer payloads during investigation.
9. Record key IDs, timestamps, affected issuer, decisions and approvers. Never include private keys, bearer tokens, customer identity data or raw request/response bodies.
10. Complete a post-incident review and obtain explicit approval before restoring the route.

## 5. Disablement and offboarding

- Remove the issuer from the explicit allowlist through an approved change.
- Disable associated verification routes until a replacement issuer is validated.
- Confirm all service instances have loaded the approved configuration.
- Remove obsolete public key material from issuer JWKS when no longer needed.
- Do not create a token registry, revocation database, tenant database or audit-event store to support offboarding.

## 6. Release evidence required

Before production approval, retain only non-sensitive operational evidence:

- Signed issuer onboarding approval and security review.
- Approved issuer, audience and JWKS configuration identifiers (not credentials).
- Synthetic token validation test results.
- Key-rotation tabletop exercise results.
- Compromise/disablement tabletop exercise results.
- Confirmation that token and request logging is disabled/redacted across service, gateway and observability layers.
- Independent reviewer sign-off.

No real identity evidence or production customer tokens may be used in these tests.
