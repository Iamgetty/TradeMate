# Metadusk Identity — initial security threat model

**Status: Engineering draft. Not a production security approval or penetration-test report.**

## Scope and security objectives

Metadusk Identity is a headless, server-to-server identity verification service. Its primary security objectives are:

1. Authenticate only explicitly trusted token issuers and reject invalid/expired credentials.
2. Authorize each request to exactly one signed tenant, product and operation scope.
3. Process identity evidence transiently in memory and never persist it.
4. Return only normalized outcomes and minimum operational metadata.
5. Fail closed when country/product/provider approval or runtime configuration is absent.
6. Prevent evidence, tokens and raw provider payloads from entering logs, traces, analytics, caches, error messages or durable stores.

## Assets and trust boundaries

| Asset | Sensitivity | Required handling |
|---|---|---|
| Integrator bearer token | High | Header only; never log, persist or expose to end-user clients |
| Signed tenant/product/scope claims | High | Trust only after signature, issuer, audience and time validation |
| Submitted identity evidence | Critical | Request-lifetime memory only; never persist or echo |
| Provider credentials | Critical | Held only by approved server-side adapter configuration; never browser-exposed |
| Raw provider response | Critical | Adapter memory only; discard after allowlist normalization |
| Normalized verification result | High | Return to caller; no result history or retrieval endpoint |
| JWKS public keys | Public | Bounded process-memory cache only |

Trust boundaries are: integrator frontend → integrator backend → Metadusk Identity → approved provider; and Metadusk Identity → configured OIDC issuer/JWKS endpoint. The browser/mobile client must never call the verification API with a Metadusk Identity bearer token.

## Implemented controls

- RS256-only JWT validation against explicit HTTPS issuer, audience and JWKS allowlists.
- Redirects are rejected for JWKS fetches; fetches have a timeout; RSA keys below 2048 bits, duplicate key IDs, oversized/control-character JWT key IDs, unsupported JOSE extensions and invalid NumericDate claims are rejected.
- Signed `tenant_id`, `products` and `scopes` claims are validated before the authorization helper grants `verification:create`.
- Tenant/product authorization performs no database lookup and trusts no caller-supplied tenant or entitlement values.
- The server-side TypeScript SDK replaces token-provider exceptions with a generic error so issuer secret text is not propagated; it rejects service URL paths, caps response bodies at 1 MiB, rejects malformed UTF-8/JSON and clears temporary response byte buffers after parsing.
- Request body limit is 14 MiB; evidence is limited to four items, 5 MiB per item and 10 MiB total. HTTP header, complete request-receipt and keep-alive deadlines are 10, 30 and 5 seconds respectively. Rejected requests close the connection after sending the response instead of draining untrusted request bodies.
- Strict request fields, ISO consent timestamp, evidence-type/product matching, base64 validation and initial JPEG/PNG/PDF signature sniffing against declared media type. Each adapter must additionally implement `validateEvidence()`; the executor calls it before provider verification, and rejects the request if it fails.
- JPEG/PNG structural preflight and bounded PNG decompression, plus PDF.js 6.5.438 parsing, run in a disposable child process with a 3-second parent deadline, 2 CPU-second `prlimit`, 128 MiB V8 heap, capped output, 14 MiB IPC and at most two concurrent parser children. PDF checks reject JavaScript open/additional actions, embedded-file attachments, interactive AcroForms, more than 20 pages and non-whitespace trailing bytes after `%%EOF`; operator and text-item totals are bounded. These are structural defenses, not full JPEG/PNG decoding, malware scanning or document-authenticity checks.
- Country/product coverage must be explicitly `live` with all approval flags and an enabled approved adapter.
- HTTP-level regression tests verify provider context is derived only from validated signed tenant claims, reject caller-supplied tenant overrides, and use request/provider canaries to assert sensitive values are not emitted to console output.
- Provider output is rebuilt from an allowlist; provider references, raw payloads and exception details are excluded from public results. Reason codes must match the fixed platform vocabulary. After normalization or rejection, the service best-effort scrubs writable strings and binary buffers throughout the adapter-owned result graph, bounded to 10,000 objects and 32 levels. This cannot erase frozen/non-writable objects, copies retained outside the returned graph, provider-side records or physical memory.
- All HTTP responses use `Cache-Control: no-store`; request buffers and evidence references are cleared where practical.
- The CI hardened-container smoke test uses a non-root user, read-only root filesystem, 32 MiB noexec/nosuid `/tmp`, 768 MiB memory with swap disabled, one CPU, 128 PIDs, no-new-privileges, all capabilities dropped, core dumps disabled and `--network none`. Health, catalogue, fail-closed verification and synthetic concurrent-load probes execute inside that network-isolated namespace; this is CI evidence only, not production deployment evidence.
- Authenticated verification requests are subject to a bounded process-local tenant fixed-window limiter (60 requests per 60 seconds by default); limiter state is memory-only, capped at 10,000 tenant entries and contains no identity evidence.
- Authenticated verification executions also use a process-local in-flight limiter (32 active executions globally and two per tenant by default); slots are acquired from the validated tenant claim and released in `finally` paths, with no request/evidence data stored in limiter state.
- Persistence-based tenant, API-key, verification acceptance, repository and outbox modules have been removed from the active service package.
- The executable service has no verification runtime by default and returns 503 until explicit configuration is supplied.

## Threats and residual risks

| Threat | Current mitigation | Remaining work / residual risk |
|---|---|---|
| Stolen bearer token | Short-lived signed JWT contract; backend-only use | Token lifetime policy, integrator secret handling guide, issuer compromise runbook and operational monitoring |
| Forged tenant/product claims | Signature, issuer/audience validation; claims read only from validated token | Approve issuer onboarding and claim-grant governance |
| Signing-key compromise | JWKS allowlist, key strength checks, bounded in-process cache; onboarding/rotation/compromise runbook documented | Exercise the runbook and approve operational issuer contacts; no immediate per-token revocation |
| Replay or duplicate request | Short-lived token and TLS deployment expectation | No durable replay prevention or idempotency; decide whether an approved stateless nonce/signature scheme is needed |
| Cross-tenant access | Tenant ID comes only from signed claim; caller-supplied tenant overrides are rejected; HTTP tests cover two authenticated tenants | Independent adversarial review of the configured production deployment |
| Oversized or malformed evidence | HTTP/per-item/aggregate limits, 30-second request-receipt deadline, strict envelope validation, parser IPC cap and bounded disposable parser | Edge enforcement, exhaustive real-world file corpus, provider-specific size rules and full image decoder qualification remain open |
| Malicious file or parser exploit | Disposable PDF.js parser and JPEG/PNG structural preflight; PDF active content, attachments, forms, page ceiling and trailing payloads rejected; PNG decompression bounded; synthetic malformed/polyglot tests; process deadline/CPU/heap/IPC/concurrency limits | Not a full JPEG/PNG decoder or malware scanner; expand adversarial corpus and process-kill/load tests; production cgroups and parser network isolation remain unconfigured; each approved adapter must perform strict decoding and authenticity checks |
| PII leakage through logs/errors | Generic errors; response excludes evidence, subject and provider references; console canary test covers request/provider secrets | Extend canary coverage to deployment middleware, structured logs, traces, metrics labels and provider-specific telemetry before production |
| Persistence by provider | Provider contract requires stateless/no-log behavior | Obtain contractual no-retention commitments and verify each provider's subprocessors, region and retention settings |
| Memory remnants | Buffers and references cleared where practical | Managed runtimes cannot guarantee physical erasure; minimize copies/lifetime and document host/snapshot risks |
| Denial of service | Bounded body/token/parser IPC sizes; 10s header, 30s request and 5s keep-alive deadlines; JWKS timeout; process-local tenant rate/in-flight limits; two parser children per process; 3s parser deadline and 2 CPU-second child limit | Production edge/gateway controls, fleet-wide capacity strategy compatible with no-persistence, backpressure and operational alerts remain open; process-local limits are not shared across replicas and reset on restart |
| Provider or jurisdiction misconfiguration | Fail-closed live coverage and approval gates | No live provider/country is currently approved; require legal, privacy, security and operational sign-off |

## Release blockers

- Approved production issuer and audience configuration.
- Token lifetime, signing-key custody, rotation and compromise procedures.
- Edge/gateway distributed rate limiting, fleet-wide concurrency limits and abuse controls that do not persist identity evidence. The in-process request and concurrency limiters are single-instance defense-in-depth only and must not be treated as distributed quotas.
- Provider contracts and adapter-specific no-storage/no-logging review. The service best-effort scrubs the returned provider object graph but cannot control adapter logging, provider-side retention, frozen objects or provider-owned copies; contractual and implementation review remain mandatory.
- Complete independent full evidence file-format/content validation, safe decoder isolation and malformed/polyglot-file defenses for every approved adapter. The generic API layer still performs prefix signature sniffing; the new isolated parser is a structural preflight, not a full JPEG/PNG decoder, malware scanner or document-authenticity engine. The mandatory `validateEvidence()` adapter gate is enforced by the executor, but no production provider adapter is approved.
- Country/product legal basis, data-transfer, provider, security and operational approvals.
- Automated tests proving sensitive data never reaches logs, traces, analytics, caches, errors or durable stores.
- Independent security review/penetration test of the configured production deployment.

This threat model does not authorize provider outreach, credential creation, infrastructure changes, deployment or activation of live country coverage.
