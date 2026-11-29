# VeriFire Service

Standalone, provider-neutral service boundary. It does not depend on TradeMate sessions, users, organizations or database tables.

## Product boundary: headless API only

VeriFire has no customer-facing UX. It does not host dashboards, login screens, verification forms, consent screens, onboarding flows, widgets or end-user portals.

Every installer/integrator must build, test and prepare its own customer-facing interface before integrating VeriFire. The integrator owns the forms, consent collection, document/biometric capture experience, progress and error states, branding, accessibility and presentation of results.

The integrator's frontend must call its own backend; that backend calls VeriFire server-to-server. Never expose a VeriFire API key or other server secret in browser/mobile code. The integrator must collect the required end-user consent and submit only the data needed for the requested check. VeriFire returns API results and events; the integrator controls how they are presented.

## Local development

Requires Node.js 24 or later.

```sh
npm install
npm run typecheck
npm test
npm start
```

The service listens on `0.0.0.0:8080` by default. Set `PORT` and `HOST` to override.

## Initial HTTP surface

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | Readiness, including catalogue availability |
| GET | `/v1/products` | Discover separately selectable products |
| GET | `/v1/products/:product/versions` | Discover releases for one product |
| POST | `/v1/platform/tenants` | Provision a tenant using an explicitly granted platform-admin identity |
| POST | `/v1/tenants/:tenantId/api-keys` | Create a tenant integration key (plaintext returned once) |
| DELETE | `/v1/tenants/:tenantId/api-keys/:keyId` | Revoke a tenant integration key |
| POST | `/v1/products/:product/verifications` | Submit a consent-attested verification request (requires explicit runtime dependencies) |

All responses are JSON, include request IDs, and use `Cache-Control: no-store`.

## Scope and security boundary

The public HTTP surface exposes health and catalogue metadata. A tenant-authenticated verification-submission route is now implemented behind explicit runtime dependency injection. The executable default remains fail-closed: without a configured persistence adapter, approved country-coverage registry and enabled provider routing metadata, submission returns 503 and no verification is accepted. The codebase includes persistence-neutral repository contracts, transactional API-key lifecycle services, authorization/scope primitives, and a tenant-provisioning domain service that creates a tenant, initial owner membership, entitlements and audit event transactionally. The platform provisioning and tenant API-key lifecycle services are now connected to HTTP routes behind explicit runtime dependencies. Platform provisioning requires a cryptographically validated OIDC identity plus an exact issuer/subject platform-admin grant; the initial owner identity is separately supplied as an OIDC token and only its validated issuer/subject are persisted. Tenant API-key create/revoke routes resolve active tenant membership from validated OIDC claims. API-key plaintext is returned once; only the SHA-256 verifier is stored. Production issuer/audience/JWKS configuration and a real persistence adapter are still not configured by the executable default. The tenant-admin authorization primitive resolves active tenant membership from validated issuer/subject claims and enforces owner/admin roles. The submission route authenticates integration API keys, checks active tenant and product entitlement, requires a country/product/subject route marked live with every approval gate and an enabled adapter, validates a strict minimal request schema and idempotency header, and calls the transactional acceptance service. It accepts metadata only; it does not accept identity documents or biometrics, execute provider checks, or call providers. The selected adapter is only a coverage gate at this stage; the outbox consumer and provider execution lifecycle remain separate work. Do not treat catalogue visibility or a local CLI selection as authorization.

The production route must remain disabled until an approved production persistence adapter and reviewed live country/provider registry are supplied. Do not configure placeholder coverage or an in-memory adapter in production. Do not persist raw identity documents, biometrics, government identifiers or provider payloads. Live provider adapters require explicit legal/provider approval.
