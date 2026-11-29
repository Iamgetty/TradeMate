# Metadusk Identity Service

Standalone, provider-neutral service boundary. It must not depend on TradeMate sessions, users, organizations or database tables.

## Product boundary: headless API only

Metadusk Identity has no customer-facing UX. It does not host dashboards, login screens, verification forms, consent screens, onboarding flows, widgets or end-user portals.

Every installer/integrator must build, test and prepare its own customer-facing interface before integrating Metadusk Identity. The integrator owns forms, consent collection, document/biometric capture, progress and error states, branding, accessibility and result presentation.

The integrator's frontend calls its own backend; that backend calls Metadusk Identity server-to-server. Never expose a Metadusk Identity credential or other server secret in browser/mobile code.

The only bundled customer-facing visual asset is the compact verification watermark:
- Metadusk Identity's own **Metadusk Identity mark** (brand) symbol.
- **Verified by Metadusk Identity**
- **Powered by Metadusk Inc.**

The watermark is attribution only, not a certification or verification result. The integrator controls placement and may display it only alongside the corresponding successful verification outcome. Final artwork and the installable asset remain outstanding.

## Stateless data handling

Metadusk Identity receives identity information, reads/processes it transiently in memory to perform the requested check, returns a normalized result, and discards the submitted information. It never saves identity details, documents, biometrics, government identifiers, end-user credentials or raw provider responses.

No database, persistence adapter, persistent key/tenant/entitlement registry, cache, durable queue, file/object storage, or other durable operational store is permitted. Sensitive values must not be written to logs, traces, analytics, metrics labels or error reports. Minimize in-memory lifetime/copies and clear mutable buffers where practical; do not claim guaranteed physical memory erasure.

## Local development

Requires Node.js 24 or later.

```sh
npm install
npm run typecheck
npm test
npm start
```

The service listens on `0.0.0.0:8080` by default. Set `PORT` and `HOST` to override.

## Intended minimal HTTP surface

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | Readiness, including catalogue availability |
| GET | `/v1/products` | Discover separately selectable products |
| GET | `/v1/products/:product/versions` | Discover releases for one product |
| POST | `/v1/products/:product/verifications` | Transient verification request/response; only after stateless auth and approved provider execution are implemented |

Tenant provisioning, persistent API-key create/revoke, durable verification acceptance, outbox delivery and repository-backed authorization are not part of the approved runtime.

## Current implementation status

The branch currently contains exploratory persistence-oriented routes and domain modules for tenant provisioning, API-key lifecycle, verification acceptance and outbox processing. They depend on `Metadusk IdentityPersistence`, conflict with the accepted product architecture and must not be treated as production functionality. They must be removed or isolated before the service is considered aligned.

The active foundation to retain and review includes the independent service shell, health/catalogue endpoints, CLI product catalogue, country capability metadata, provider adapter boundary and research documents. No live verification provider, approved production country route or production stateless authentication configuration is currently established.

All responses should use `Cache-Control: no-store`, strict request size/schema validation, generic safe errors and request IDs that contain no identity information. Request bodies, authorization headers, identity values and raw provider responses must never be logged.
