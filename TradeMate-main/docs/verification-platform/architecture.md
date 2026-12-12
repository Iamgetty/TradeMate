# Metadusk Identity — Authoritative Architecture

**Status:** Product architecture decision. This document supersedes earlier persistence-oriented architecture proposals.

## Product definition

Metadusk Identity is an independent, headless, API-first verification platform and developer toolchain. It is not a consumer application or hosted KYC website. TradeMate may be an integration client; it is not Metadusk Identity's product identity or tenant boundary.

The integrating business owns and operates its complete customer experience. It must prepare its own interface before installing or integrating Metadusk Identity. Its frontend calls its own backend; that backend communicates with Metadusk Identity server-to-server. Metadusk Identity credentials must never be exposed in browser or mobile code.

Metadusk Identity does not provide a dashboard, login portal, onboarding screens, end-user forms, consent screens, document/biometric capture UI, embedded verification widgets or a mandatory customer journey.

## Only bundled visual asset: verification watermark

The only customer-facing visual asset bundled with an installed Metadusk Identity product is a compact verification watermark/badge. It uses Metadusk Identity's own brand mark; final artwork is pending. Do not reuse or imitate a reference badge's unrelated logo.

Required attribution:
- **Verified by Metadusk Identity**
- **Powered by Metadusk Inc.**

The badge is attribution only. It is not a verification result, certification, guarantee or assurance claim. The integrating business controls its placement and must display it only alongside the corresponding successful verification outcome. Its design must not overstate the API's actual result or assurance level.

An initial compact SVG attribution badge is available at packages/verification-assets/verification-attribution-badge.svg. It uses a provisional Metadusk monogram; brand-owner approval is still required before production use. No dashboard or broader visual platform is required.

## Stateless verification and absolute no-storage rule

Metadusk Identity must receive identity information, read and process it **temporarily in memory** to perform the requested verification, return a normalized result, and discard the submitted information.

Temporary in-memory processing is necessary and permitted. Persistent storage or retention is forbidden. Metadusk Identity must not save identity details, identity documents, biometrics, government identifiers, end-user credentials, raw provider responses, or other submitted identity evidence.

This prohibition applies to databases, files, object storage, caches, logs, traces, analytics, durable queues, backups, error reports and any other persistent or durable operational store. Do not introduce a persistence adapter, database schema, migration or storage service.

The runtime must:
- Minimize sensitive-value lifetime and copies in memory; clear mutable buffers where practical.
- Never include request bodies, identity values, API keys, provider payloads or secrets in logs, traces, metrics labels or errors.
- Return only the normalized outcome and the minimum non-sensitive response metadata needed by the integrator.
- Avoid storing verification cases or results for later retrieval. The integrator receives the result in the request/response lifecycle.
- Not promise durable idempotency, replay protection, audit retention, durable key revocation, asynchronous delivery or historical result retrieval unless a separately approved stateless design actually provides the guarantee.
- Not claim guaranteed physical memory erasure in a managed runtime.

## Stateless authentication and integration security

Authentication and authorization must not rely on a Metadusk Identity database or persistent key registry. The current foundation validates RS256 JWTs against explicit HTTPS issuer, audience and JWKS allowlists, then derives tenant/product/scope access from signed `tenant_id`, `products` and `scopes` claims. The first supported operation scope is `verification:create`. The claim gate accepts only the validated identity object; caller-supplied tenant or entitlement values are not trusted.

This is not yet a production authorization deployment: trusted issuer onboarding, claim-grant operations, signing-key custody/rotation runbooks, token lifetime policy and incident response still require approval, and the verification HTTP route is not enabled. There is no per-token immediate revocation, durable replay protection, idempotency registry or historical audit. Do not silently introduce storage to obtain those guarantees.

Provider credentials and secret custody remain unresolved and must not be implemented until explicitly approved. No provider integration may be represented as live without contractual access, legal basis, permitted purpose, security review and country-specific approval.

## Verification lifecycle

1. Integrator's backend submits the minimum required evidence and purpose/consent attestation over TLS.
2. Metadusk Identity validates the request and its stateless authorization context.
3. The service selects only an explicitly approved country/product/provider capability.
4. It reads and processes submitted evidence transiently in memory and calls an approved provider where configured.
5. It normalizes the provider response into documented outcomes such as `verified`, `not_verified`, `inconclusive`, `manual_review` or `not_supported`.
6. It returns the normalized response directly to the integrator and discards submitted identity information and raw provider data.

A provider outage or unavailable jurisdiction must never be represented as a negative identity finding. Catalogue presence does not imply provider access or live country coverage.

## Developer experience

The developer-facing surface may include a CLI, SDKs, versioned API, API reference, integration guides, examples, test tooling and a sandbox. These are developer tools, not customer-facing UX. A server-to-server TypeScript integration example is maintained at docs/verification-platform/examples/server-to-server-typescript.md; it uses synthetic illustrative components and does not imply a live provider or entitlement. The CLI's local product selection is not a hosted entitlement or proof of authorization.

The product catalogue currently contains 13 proposed selectable products. Catalogue status is not a claim that those products are implemented, generally available or supported by live providers.

## Country and provider controls

Use ISO country identifiers and explicit country/product capability metadata. Route only to providers with approved access, legal basis, permitted purpose, data-processing terms and technical specifications. A country is not production-supported until its legal, contractual, technical, security and operational gates pass. Fail closed when coverage is unavailable; do not silently downgrade assurance.

The existing African market research and qualification documents are diligence artifacts, not provider selection, outreach approval, production integration or live coverage.

## Current implementation boundary

Persistence-oriented tenant provisioning, API-key lifecycle, verification acceptance, repository contracts and outbox modules have been removed from the service package. The active service build has no persistence adapter or database integration.

The active service now has health/catalogue endpoints, a gated authenticated verification POST route, a signed-claim authorization helper, strict bounded evidence validation and an in-memory provider execution helper. The route returns unavailable unless a runtime is explicitly configured with an approved OIDC validator, country coverage registry and provider adapters. No live verification provider, approved production issuer configuration or production country route has been established. KYC, KYB and biometric have initial request shapes; the other catalogue products remain proposals without implemented request/provider paths.

## Infrastructure and change control

No AWS or Cloudflare infrastructure, DNS, IAM, secrets, bindings, deployment or account settings changes are authorized by this architecture document. Any such change requires explicit approval. Do not use Render; the project has migrated away from it.
