# Metadusk Identity — initial security threat model

**Status: Engineering draft. Not a production security approval or penetration-test report.**

## Scope and security objectives

Metadusk Identity is a headless, server-to-server identity verification service. Its primary security objectives are:

1. Authenticate only explicitly trusted token issuers and reject invalid/expired credentials.
2. Authorize each request to exactly one signed tenant, product and operation scope.
3. Process identity evidence transiently in memory and never persist it.
4. Return only normalized outcomes; retain no request-level operational metadata, telemetry or forensic history.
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

- RS256-only JWT validation against explicit HTTPS issuer, audience and JWKS allowlists. IP-literal, localhost, `.local` and `.internal` issuer/JWKS endpoints are rejected.
- Redirects are rejected for JWKS fetches; fetches have a timeout; RSA keys below 2048 bits, duplicate key IDs, oversized/control-character JWT key IDs, unsupported JOSE extensions and invalid NumericDate claims are rejected. JWKS containing private RSA parameters are rejected, and the in-memory cache stores only the public RSA fields used for verification.
- The OIDC validator supports process-local emergency issuer-key cache invalidation. A generation guard prevents an in-flight stale JWKS response from restoring keys after invalidation; synthetic tests cover old-key rejection, replacement-key acceptance, stale-refresh races and untrusted issuer rejection. Fleet-wide emergency revocation still requires invalidating/restarting every verifier process.
- Signed `tenant_id`, `products` and `scopes` claims are validated before the authorization helper grants `verification:create`.
- Tenant/product authorization performs no database lookup and trusts no caller-supplied tenant or entitlement values.
- The server-side TypeScript SDK replaces token-provider exceptions with a generic error so issuer secret text is not propagated; it rejects service URL paths, caps response bodies at 1 MiB, rejects malformed UTF-8/JSON and clears temporary response byte buffers after parsing.
- Request body limit is 14 MiB; evidence is limited to four items, 5 MiB per item and 10 MiB total. HTTP header, complete request-receipt and keep-alive deadlines are 10, 30 and 5 seconds respectively. Rejected requests close the connection after sending the response instead of draining untrusted request bodies.
- Strict request fields, ISO consent timestamp, evidence-type/product matching, base64 validation and initial JPEG/PNG/PDF signature sniffing against declared media type. Each adapter must additionally implement `validateEvidence()`; the executor calls it before provider verification, and rejects the request if it fails.
- JPEG/PNG structural preflight and bounded PNG decompression, plus PDF.js 6.5.438 parsing, run in a disposable child process with a 3-second parent deadline, a statically linked native launcher applying RLIMIT_CPU=2s, RLIMIT_NOFILE=64, RLIMIT_FSIZE=0, RLIMIT_CORE=0, `PR_SET_NO_NEW_PRIVS` and `PR_SET_DUMPABLE=0`, closing inherited descriptors above stdio, executing Node with only `LANG=C` and `TZ=UTC` in its environment, and installing an architecture-checked seccomp filter that denies socket creation, connect/bind/listen/accept and `io_uring` syscalls while retaining local socketpair data-path IPC; the CI smoke test requires both IPv4 loopback and IPv6 loopback TCP attempts to fail with `EPERM`, a 128 MiB V8 heap, capped output, 14 MiB IPC and at most two concurrent parser children. CI asserts a parser TCP connection attempt fails with `EPERM` while synthetic PNG parsing succeeds. PDF checks reject JavaScript open/additional actions, embedded-file attachments, interactive AcroForms, more than 20 pages and non-whitespace trailing bytes after `%%EOF`; operator and text-item totals are bounded. These are structural defenses, not full JPEG/PNG decoding, malware scanning or document-authenticity checks.
- Country/product coverage must be explicitly `live` with all approval flags and an enabled approved adapter.
- HTTP-level regression tests verify provider context is derived only from validated signed tenant claims, reject caller-supplied tenant overrides, and use request/provider canaries to assert sensitive values are not emitted to console output.
- Provider output is rebuilt from an allowlist; provider references, raw payloads and exception details are excluded from public results. Reason codes must match the fixed platform vocabulary. After normalization or rejection, the service best-effort scrubs writable strings and binary buffers throughout the adapter-owned result graph, bounded to 10,000 objects and 32 levels. This cannot erase frozen/non-writable objects, copies retained outside the returned graph, provider-side records or physical memory.
- All HTTP responses use `Cache-Control: no-store`; request buffers and evidence references are cleared where practical.
- The CI hardened-container smoke test uses a non-root user, read-only root filesystem, 32 MiB noexec/nosuid `/tmp`, 768 MiB memory with swap disabled, one CPU, 128 PIDs, no-new-privileges, all capabilities dropped, core dumps disabled and `--network none`. Health, catalogue, fail-closed verification, synthetic concurrent-load, native parser resource-limit and synthetic PNG parsing probes execute inside that network-isolated namespace. Latest complete success: workflow run `46463387045` on head `1fda532e83c99a41b282ed2f9caf6f959188383e`, including IPv4/IPv6 parser network-denial probes; this is CI evidence only, not production deployment evidence.
- Authenticated verification requests are subject to a bounded process-local tenant fixed-window limiter (60 requests per 60 seconds by default); limiter state is memory-only, capped at 10,000 tenant entries and contains no identity evidence.
- Authenticated verification executions also use a process-local in-flight limiter (32 active executions globally and two per tenant by default); slots are acquired from the validated tenant claim and released in `finally` paths, with no request/evidence data stored in limiter state.
- Persistence-based tenant, API-key, verification acceptance, repository and outbox modules have been removed from the active service package.
- The executable service has no verification runtime by default and returns 503 until explicit configuration is supplied.

## Threats and residual risks

| Threat | Current mitigation | Remaining work / residual risk |
|---|---|---|
| Stolen bearer token | Short-lived signed JWT contract; backend-only use | Token lifetime policy, integrator secret handling guide and issuer compromise runbook. Retained request-level operational monitoring is prohibited under Option A |
| Forged tenant/product claims | Signature, issuer/audience validation; claims read only from validated token | Approve issuer onboarding and claim-grant governance |
| Signing-key compromise | JWKS allowlist, key strength checks, bounded in-process cache, process-local emergency invalidation with stale-refresh race protection; onboarding/rotation/compromise runbook documented | Exercise the runbook across all verifier processes and approve issuer contacts; no shared revocation channel or immediate per-token revocation |
| Replay or duplicate request | Short-lived token and TLS deployment expectation | No durable replay prevention or idempotency; decide whether an approved stateless nonce/signature scheme is needed |
| Cross-tenant access | Tenant ID comes only from signed claim; caller-supplied tenant overrides are rejected; HTTP tests cover two authenticated tenants | Independent adversarial review of the configured production deployment |
| Oversized or malformed evidence | HTTP/per-item/aggregate limits, 30-second request-receipt deadline, strict envelope validation, parser IPC cap and bounded disposable parser | Edge enforcement, exhaustive real-world file corpus, provider-specific size rules and full image decoder qualification remain open |
| Malicious file or parser exploit | Disposable PDF.js parser and JPEG/PNG structural preflight; PDF active content, attachments, forms, page ceiling and trailing payloads rejected; PNG decompression bounded; synthetic malformed/polyglot tests; process deadline/CPU/heap/IPC/concurrency limits | Not a full JPEG/PNG decoder or malware scanner; expand adversarial corpus and process-kill/load tests; a production socket-activated parser path and systemd unit template now define per-request private network namespaces and cgroups, but they are not installed or qualified on an approved AWS host; seccomp syscall denial is defense-in-depth, not proof of the deployed namespace. Each approved adapter must perform strict decoding and authenticity checks |
| PII leakage through logs/errors | Generic errors; response excludes evidence, subject and provider references; console canary test covers request/provider secrets | Verify deployment middleware, Cloudflare/WAF diagnostics, provider adapters and platform tooling retain no request bodies, evidence, tokens, tenant/subject identifiers or provider payloads; retained observability is prohibited under Option A |
| Persistence by provider | Provider contract requires stateless/no-log behavior | Obtain contractual no-retention commitments and verify each provider's subprocessors, region and retention settings |
| Memory remnants | Buffers and references cleared where practical | Managed runtimes cannot guarantee physical erasure; minimize copies/lifetime and document host/snapshot risks |
| Denial of service | Bounded body/token/parser IPC sizes; 10s header, 30s request and 5s keep-alive deadlines; JWKS timeout; process-local tenant rate/in-flight limits; two parser children per process; 3s parser deadline and 2 CPU-second child limit | Production edge body-size/framing enforcement and memory-safe backpressure remain open. Fleet-wide retained counters and operational alerts are excluded under Option A; process-local limits are not shared across replicas and reset on restart |
| Provider or jurisdiction misconfiguration | Fail-closed live coverage and approval gates | No live provider/country is currently approved; require legal, privacy, security and operational sign-off |

## Release blockers

- Approved production issuer and audience configuration.
- Token lifetime, signing-key custody, rotation and compromise procedures.
- Process-local request and concurrency controls are the only approved counters under Option A. Fleet-wide rate-limit counters, distributed replay state and retained abuse telemetry are excluded; the existing in-process limiters are single-instance defense-in-depth only and must not be treated as distributed quotas.
- Provider contracts and adapter-specific no-storage/no-logging review. The service best-effort scrubs the returned provider object graph but cannot control adapter logging, provider-side retention, frozen objects or provider-owned copies; contractual and implementation review remain mandatory.
- Complete independent parser network-namespace and cgroup isolation, full evidence file-format/content validation, safe decoder isolation and malformed/polyglot-file defenses for every approved adapter. The generic API layer still performs prefix signature sniffing; the new isolated parser is a structural preflight, not a full JPEG/PNG decoder, malware scanner or document-authenticity engine. The mandatory `validateEvidence()` adapter gate is enforced by the executor, but no production provider adapter is approved.
- Country/product legal basis, data-transfer, provider, security and operational approvals.
- Automated tests proving sensitive data never reaches logs, traces, analytics, caches, errors or durable stores.
- Independent security review/penetration test of the configured production deployment.

This threat model does not authorize provider outreach, credential creation, infrastructure changes, deployment or activation of live country coverage.


## Expanded security work and evidence (30 November 2026)

- CI generates SPDX 2.3 dependency inventories for the verification service, SDK and CLI. Latest artifact `metadusk-dependency-sboms` is from workflow run `46458006820`, with 14-day retention.
- Both build/dependency stages use pinned Node 24.22.3 Bookworm-slim digest `sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530`. The runtime uses signed Google Distroless Node 24 Debian 12 digest `sha256:14d42e2511532589a7c7e01a753667a74fcc96266e137e8125006b87b0c32d0a`, with the exact Node 24.22.3 binary copied from the pinned Bookworm build stage. The runtime overlays the current patched Debian Bookworm `libssl3` package; the build fails unless its version is at least `3.0.22-1~deb12u2`. No npm, package manager, shell or util-linux is shipped in the runtime.
- Workflow run `46458006820` passed the Trivy HIGH/CRITICAL image scan, generated the SPDX 2.3 image SBOM, exported the exact scanned image archive, generated GitHub provenance attestations for both archive and SBOM, and verified both with `gh attestation verify`. The image archive and SBOM are retained as 14-day CI artifacts only; no image was pushed or released.
- Production parser isolation is specified in `production-runtime-isolation-design.md`. The production code path now fails closed unless `METADUSK_PARSER_SOCKET` is configured; systemd socket/template units define per-request private network and cgroup boundaries. Those units are reference artifacts only and have not been installed or qualified on an approved AWS host. This remains a release blocker.
- Issuer rotation/compromise exercises, provider adapter contract and privacy gates, and independent penetration/biometric assurance are specified in `issuer-key-security-runbook.md`, `provider-adapter-security-qualification.md` and `independent-assurance-plan.md`. These are procedures, not evidence that exercises, contracts or independent evaluations have occurred.
- The strict no-persistence decision remains unchanged. No request/evidence/provider result telemetry, counters, cache, queue, database, object store, durable nonce or idempotency state is permitted. No production deployment or provider route has been activated.

## Release evidence discipline

A checklist, reference ID, code gate or CI green result is not proof of a legal approval, provider contract, independent evaluation, production network boundary or penetration test. Every external gate requires a verifiable report or approval, exact scope and expiry, independent reviewer and explicit owner sign-off. Keep production verification disabled until all applicable gates are genuinely satisfied.
