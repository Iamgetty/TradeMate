# Metadusk Identity African country authentication and verification architecture

## Product requirement

Metadusk Identity supports country-aware verification through one stable, headless, server-to-server API. Country support is a first-class platform dimension; it is never inferred from a provider's marketing claim or a neighbouring country's coverage.

Authentication and end-user verification are separate:

1. **Integration authentication and authorization:** validate a short-lived RS256 bearer token from an explicitly allowlisted issuer and audience. The signed token carries `tenant_id`, `products` and `scopes` claims. The active authorization gate requires the requested product and `verification:create` scope. There is no API-key registry, tenant database, entitlement database or durable revocation list.
2. **End-user verification:** evaluate only the evidence and legally available source appropriate to the subject's country, product and approved assurance level.

A valid integrator token authenticates the calling backend; it does not prove the identity of the end user being checked. The integrator owns customer-facing UX, notices, consent capture and its own backend. Browser/mobile applications must never receive Metadusk Identity bearer tokens or provider credentials.

## One API, country-aware verification

The implemented route is:

`POST /v1/products/{productId}/verifications`

The initial request identifies:
- product path and supported verification `kind`;
- subject type and opaque integrator reference;
- country code using ISO 3166-1 alpha-2;
- explicit consent attestation and notice version;
- bounded base64 evidence items appropriate to the requested kind.

The initial request shapes cover KYC (`individual_identity`, `government_id`, `face_match`, `liveness`), KYB (`business_registry`, `business_ownership`) and biometric (`face_match`, `liveness`). Other catalogue products remain proposals without request/provider implementations. The API reference defines the exact request and response contract.

There is no durable idempotency key, replay registry or result history. The service returns an ephemeral verification ID and a normalized result in the same response. It does not expose a later result-retrieval endpoint.

Evidence is held in request-lifecycle memory only. The current HTTP contract caps the body at 14 MiB, with at most four evidence items, 5 MiB decoded per item and 10 MiB decoded total. The request validator checks evidence envelope, declared media type, base64 encoding and size. Provider adapters must additionally validate actual file signatures/content and provider-specific constraints before any live route is enabled. Evidence is never returned, persisted or logged. Clearing mutable buffers and references is best-effort; managed runtimes do not guarantee physical memory erasure.

## Country coverage registry

The service has a typed, versioned, server-owned coverage registry contract. Registry records contain capability and approval metadata only—not identity evidence, provider credentials, provider account login details or raw provider responses.

Each country/product entry records:
- ISO country code and supported subject type;
- accepted evidence/document categories and assurance levels;
- approved provider adapter identifiers and contractual coverage;
- policy version, effective date and last review date;
- legal, provider-contract, security, operations and privacy/transfer approval flags.

Coverage status is explicit:
- `not_assessed`: research and legal review not completed;
- `planned`: candidate country, no live capability;
- `pilot`: restricted testing only;
- `live`: all approvals are evidenced and an enabled approved adapter is allowlisted;
- `degraded`: no automatic fallback; route remains unavailable unless an explicitly approved route is configured;
- `suspended`: no new checks accepted.

A country/product pair becomes `live` only after technical tests, provider contract and permitted use, legal/privacy review, security review, operational support and country-specific data-transfer/residency approvals are complete. The resolver rejects planned, not-assessed, suspended, degraded, future-effective, mismatched and unapproved routes.

## Country coverage strategy

- Use ISO 3166-1 alpha-2 codes internally; maintain a reviewed country/territory reference list. The current 54-country African-state list is a technical starting point, not a legal definition of every territory or jurisdiction.
- Assess each jurisdiction independently. Do not infer national-ID access, document formats, registry connectivity, legal permissions or provider coverage from neighbouring countries.
- Treat country-specific evidence categories, transliteration/name-matching rules and assurance limits as reviewed policy, not scattered conditionals.
- Integrators own localized end-user notices and consent experiences; Metadusk Identity provides no customer-facing capture UI.
- Provide a consistent result envelope while exposing method/assurance limitations, timestamps and safe reason codes. Never present a result as stronger than the underlying check.
- Where automated checks are unavailable or legally unsuitable, return a safe unavailable/inconclusive result; never silently downgrade assurance or claim success.

## Provider routing

Provider adapters are country- and product-scoped. The routing service must:
1. validate the signed tenant, product and operation scope;
2. validate that the requested country/product/assurance combination is explicitly live;
3. select only an enabled adapter allowlisted for that country, product and assurance level;
4. enforce data-minimization and approved transfer policy;
5. pass evidence only in memory to the adapter;
6. normalize provider output through an allowlist, excluding raw payloads, provider references and exception details;
7. discard submitted evidence and raw provider response references after the request.

Provider outages must not cause automatic routing to an unapproved provider or cross-border destination. Provider credentials must remain in approved server-side secret custody and must never be returned to clients or written to logs. The current PR does not contain a contracted/live provider adapter.

## Result model principles

The active executor returns a completed result with one normalized outcome:
- `verified`;
- `not_verified`;
- `inconclusive`;
- `manual_review`;
- `not_supported`.

The result identifies the ephemeral verification ID, country, policy version, timestamps, normalized checks, safe reason codes and provider key. It does not include the subject reference, evidence, provider correlation reference, raw provider response or a durable retrieval token. Pending/async results and historical retrieval are not supported.

## Security, privacy and compliance gates

Before enabling a country/product pair, document:
- the permitted purpose and lawful basis for the specific check;
- customer/controller and Metadusk Identity processor/subprocessor roles;
- source-provider eligibility and written delegation permission;
- cross-border transfer and data-residency analysis, including remote support access;
- evidence minimization and request-lifecycle handling;
- provider no-retention/no-logging commitments and subprocessors;
- security controls, incident response and operational support;
- sanctions/AML or other regulated-use restrictions relevant to the product;
- human review, dispute and correction process for adverse or inconclusive outcomes.

No identity evidence, raw provider response, API key, tenant record, entitlement, verification result, audit event, idempotency record or outbox event may be written to a database, file/object storage, durable queue, cache, logs, traces, analytics or backups. Metadusk Identity is intentionally stateless. It does not promise durable audit, replay protection, immediate per-token revocation, idempotency or historical result retrieval.

Do not assume one pan-African privacy or identity law. Requirements must be reviewed per jurisdiction and provider/data flow. This document is an engineering architecture requirement, not legal advice or a claim of regulatory approval.

## Rollout plan

1. Maintain the country/jurisdiction inventory and legal review process.
2. Keep the coverage resolver fail-closed; no country is live until every approval is documented.
3. Qualify customer demand and institutional/provider access before selecting an integration.
4. Implement provider adapters and contract tests using synthetic/test identities only.
5. Validate actual file signatures/content, provider constraints, no-log/no-persistence behavior and normalized response mapping.
6. Complete a country-specific approval pack before any live enablement.
7. Expand country by country while publishing an accurate live-coverage matrix.

## Current implementation status

The service contains a typed 54-country African-state reference list, versioned country/product coverage contracts and a fail-closed resolver. It has an authenticated verification HTTP route and an in-memory executor, but the executable service starts without a verification runtime and returns 503 for verification requests unless an explicit OIDC validator, approved coverage registry and approved provider adapters are injected.

No production issuer is configured. No provider has been selected or contracted. No country/product pair is approved as live. The first-wave countries remain research priorities only; none should be advertised as production-supported.

The service contains no database, repository adapter or persistence integration. Former persistence-oriented tenant provisioning, API-key lifecycle, verification acceptance and outbox prototypes have been removed. Provider access, legal approvals, rate limiting, production issuer operations, provider-specific file validation and independent security review remain release gates.
