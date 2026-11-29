# Metadusk Identity API v1 — verification request contract

**Status: Implemented request/response contract and gated HTTP route. Not production-enabled.**

Base path: `/v1`

## Authentication

Verification requests use exactly one `Authorization: Bearer <JWT>` header. Tokens must be RS256-signed by an explicitly allowlisted HTTPS issuer, match the configured audience and pass signature, JWKS, time and JOSE validation.

The signed token must include:

- `tenant_id`: tenant identifier.
- `products`: product IDs granted to the tenant.
- `scopes`: operation scopes; `verification:create` is required.

The requested product must appear in the signed `products` claim. Caller-provided tenant IDs or product grants in JSON, headers or query parameters are ignored.

## Create a verification

`POST /v1/products/{productId}/verifications`

Headers:

```http
Authorization: Bearer <short-lived-signed-token>
Content-Type: application/json
```

Example KYC request:

```json
{
  "kind": "government_id",
  "countryCode": "NG",
  "subject": {
    "reference": "customer-reference-from-integrator",
    "type": "individual"
  },
  "consent": {
    "captured": true,
    "capturedAt": "2026-11-29T09:59:00.000Z",
    "noticeVersion": "notice-v1"
  },
  "evidence": [
    {
      "type": "government_id_front",
      "mediaType": "image/jpeg",
      "data": "<base64-encoded-document-image>"
    }
  ]
}
```

The subject reference is an opaque integrator reference and is not echoed in the result. Consent is collected and managed by the integrator; Metadusk Identity provides no consent screen or end-user interface.

### Supported request kinds at this stage

| Product | Supported kinds | Required evidence |
|---|---|---|
| `kyc` | `individual_identity`, `government_id` | `government_id_front` |
| `kyc` | `face_match` | `government_id_front`, `selfie` |
| `kyc` | `liveness` | `selfie` |
| `kyb` | `business_registry`, `business_ownership` | `business_registration` |
| `biometric` | `face_match`, `liveness` | Same evidence requirements as above |

Evidence media types are `image/jpeg`, `image/png` and `application/pdf`; selfies cannot be PDFs. The validator allows up to four evidence items, 5 MiB decoded per item, 10 MiB decoded total and a 14 MiB HTTP body. It checks the initial file-signature bytes against the declared media type before provider invocation. This is signature sniffing, not full file parsing or malware/polyglot detection; each approved provider adapter must still perform strict format/content validation and safe decoding. Evidence is accepted as base64 and held only for the request lifecycle.

The remaining catalogue products do not yet have request contracts or provider integrations. Catalogue presence is not availability.

## Successful response

```json
{
  "apiVersion": "v1",
  "verification": {
    "id": "ephemeral-verification-id",
    "status": "completed",
    "outcome": "verified",
    "countryCode": "NG",
    "policyVersion": "ng-kyc-v1",
    "createdAt": "2026-11-29T10:00:00.000Z",
    "updatedAt": "2026-11-29T10:00:01.000Z",
    "checks": [
      {
        "check": "government_id",
        "outcome": "verified",
        "reasonCodes": ["DOCUMENT_VALID"],
        "checkedAt": "2026-11-29T10:00:01.000Z",
        "source": { "provider": "approved-provider-key" }
      }
    ]
  },
  "requestId": "ephemeral-request-id"
}
```

Only normalized outcomes and minimum operational metadata are returned. Submitted evidence, subject reference, raw provider payload and provider exception details are excluded. Provider reason codes are mapped to a fixed platform vocabulary; unknown or identifier-bearing values are rejected. The verification ID is ephemeral; no result history or retrieval endpoint is provided.

## Error responses

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `invalid_request` / `invalid_verification_request` / `invalid_evidence` | Invalid JSON, schema, consent, evidence envelope or provider-specific evidence validation rejection |
| 401 | `unauthorized` | Missing or invalid bearer token |
| 403 | `forbidden` | Token lacks tenant/product/scope authorization |
| 413 | `request_too_large` | Request exceeds body limit |
| 422 | `coverage_unavailable` | No explicitly live approved country/product route |
| 502 | `provider_unavailable` | Provider could not complete the check |
| 503 | `verification_unavailable` / `authentication_unavailable` | No configured verification runtime or issuer/JWKS infrastructure unavailable |

Every response uses `Cache-Control: no-store`. Errors do not include evidence, provider payloads, credentials or identity values.

## Production gates

The HTTP route is deliberately disabled unless the server is created with an explicit OIDC validator, approved country coverage registry and approved provider adapters. The default executable service currently starts without this runtime and therefore returns 503 for verification POST requests.

Before enabling a live route, provider adapters must implement and test the mandatory `validateEvidence()` method for full file-format/content validation and safe decoding beyond the generic prefix signature check, reject malformed/polyglot files, enforce provider-specific evidence constraints, meet legal/contractual/data-transfer approvals, avoid all persistence and logging, and return only normalized output. Issuer onboarding, key custody/rotation procedures, rate limiting, deployment configuration and jurisdiction approvals remain release gates.

No identity evidence is written to disk, a database, logs, traces, analytics, caches, durable queues or backups. Mutable buffers are cleared where practical; managed runtimes do not guarantee physical memory erasure.
