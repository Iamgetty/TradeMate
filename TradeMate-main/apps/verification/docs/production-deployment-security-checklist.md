# Metadusk Identity production deployment and security release checklist

**Status:** release-blocking checklist; not a deployment authorization. This document does not approve an issuer, provider, country route, infrastructure change, DNS change, secret, or production launch.

## 1. Product and data boundary

- [ ] Keep the service headless and server-to-server. Integrators own end-user capture, notices, consent UX and customer support.
- [ ] Keep verification request execution stateless. Do not add a database, durable queue, cache, object/file store, evidence archive, result history, durable idempotency table or audit-event store.
- [ ] Process evidence only in request-scoped memory. Return only normalized outcome, approved reason codes, timestamps, country and policy metadata.
- [ ] Review every new dependency, middleware, proxy, APM agent and crash reporter for request-body, header, exception and local-variable capture.
- [ ] Verify no raw ID, selfie, MRZ, biometric template, national identifier, provider payload, token or credential reaches logs, traces, analytics, metrics labels, crash reports, backups or support tooling.
- [ ] Treat JavaScript buffer/reference clearing as best effort only; do not claim physical memory erasure in a managed runtime.
- [ ] Keep retention/deletion promises aligned with the actual provider contract and processing path. Metadusk's own stateless path does not prove a provider discards data.

## 2. Identity, tenant and issuer trust

- [ ] Approve the production issuer, exact issuer URL, audience, signing algorithm, JWKS source and allowed key types through a documented security review.
- [ ] Approve tenant onboarding and the authoritative process for granting tenant_id, product and scope claims. Do not accept tenant identity or privilege overrides from request bodies.
- [ ] Set and document maximum token lifetime, clock-skew policy, key rotation cadence and overlap window.
- [ ] Exercise signing-key compromise, emergency key removal, issuer outage and recovery runbooks.
- [ ] Confirm the residual limitation: stateless JWT validation does not provide immediate per-token revocation or durable replay prevention.
- [ ] Confirm server credentials are held only by integrator backends; never expose them to browsers, mobile apps, CLI output or source control.
- [ ] Require TLS for every public and service-to-service hop; validate origin, host and forwarded-header trust boundaries.

## 3. Edge and runtime abuse controls

- [x] Product owner decision recorded 2026-11-30: retain strict no-persistence (Option A). No shared persistent tenant rate-limit/fleet-wide concurrency backend is permitted. Keep only bounded process-local controls; do not claim fleet-wide quotas, cross-instance concurrency caps or durable replay prevention. The shared-abuse-control interface was removed. A recursive inspection of the current PR branch found no Metadusk Durable Object implementation, Wrangler manifest or Worker binding; the Cloudflare account preflight found no Metadusk Durable Object namespace. See `docs/verification-platform/architecture-decision-abuse-controls.md`.
- [x] Production verification POST requests fail closed with `verification_disabled_by_no_persistence_policy`, regardless of configured runtime or injected shared-control objects. This is an intentional product gate, not a temporary backend outage.
- [ ] Evaluate network protections such as TLS, strict request framing and origin restriction. Do not enable vendor-managed rate counters or retained WAF/request telemetry unless the product owner explicitly changes the no-persistence decision.
- [x] Retain process-local in-flight ceilings (32 global / two per tenant by default), request deadlines, connection limits and bounded worker pools as defense-in-depth only. They reset on restart and do not provide fleet-wide ceilings.
- [ ] Enforce request-body, evidence-count, per-file and aggregate byte limits at the edge and again in the service. The service enforces a 14 MiB JSON body ceiling, up to four evidence items, 5 MiB per item and 10 MiB aggregate evidence; edge enforcement remains unqualified.
- [ ] Reject unsupported media types and malformed encodings before expensive parsing or provider calls.
- [x] Enforce a 20-second provider-check deadline and 12-second per-native-stage deadline using AbortSignal; late provider/native results are best-effort scrubbed. Adapters must honor cancellation because a timed-out promise cannot forcibly stop non-cooperative third-party code.
- [ ] Add bounded retries only where safe, circuit breaking and provider-specific concurrency controls. Never retry identity checks blindly where it could create duplicate processing or charges.
- [x] Run production passport OCR in a dedicated child OS process with bounded evidence-only IPC, capped stdout, discarded stderr, a 12-second parent deadline/SIGKILL and a 256 MiB V8 heap ceiling. This is not a full decoder sandbox or per-process CPU/native-memory limit.
- [x] Run JPEG/PNG structural preflight, bounded PNG decompression and PDF.js 6.5.438 document parsing in a disposable child OS process. Only media type and evidence bytes cross IPC; stdout is capped, stderr discarded, the parent enforces a 3-second deadline/SIGKILL, the child V8 heap is capped at 128 MiB, parser IPC is capped at 14 MiB and no more than two parser children run concurrently per service process. PDF parsing rejects open/additional JavaScript actions, attachments and interactive forms, rejects non-whitespace bytes after `%%EOF`, and bounds page count, operator count and text-item count. CI synthetic tests cover malformed/truncated inputs, image decompression limits, PDF active content, attachments, forms, page ceilings and trailing polyglot payloads. This is not a complete JPEG/PNG decoder or document-authenticity check; approved provider adapters must still perform provider-specific decoding and authenticity checks.
- [x] Launch the parser through a statically linked native helper in the runtime image. It applies a two-CPU-second hard limit, 64 open-file-descriptor limit, zero file growth, zero core dumps, `PR_SET_NO_NEW_PRIVS` and `PR_SET_DUMPABLE=0` before `exec`ing Node. The child runs from `/tmp` with a minimal environment; production fails closed if the configured helper is missing. The runtime image does not ship `prlimit`, util-linux, npm, a shell or a package manager.
- [x] CI-only hardened-container qualification runs the service as non-root with a read-only root, 32 MiB `/tmp`, 768 MiB memory/swap cap, one CPU, 128-PID ceiling, no-new-privileges, all Linux capabilities dropped, core dumps disabled and an isolated `--network none` namespace. Health/catalogue/disabled-verification probes, synthetic concurrent HTTP load, native parser rlimits and a synthetic PNG parse run inside that container; post-load memory headroom is checked. Latest complete qualification including IPv4 and IPv6 parser network-denial probes is workflow run `46463387045` on head `1fda532e83c99a41b282ed2f9caf6f959188383e`. This is CI evidence only, not proof that a production deployment applies the same limits.
- [x] Added a production parser socket client that requires `METADUSK_PARSER_SOCKET`; production no longer falls back to an inline child process. Added systemd `Accept=yes` socket/template reference units that assign each request its own parser service process, private network namespace, AF_UNIX-only address families, masked host `/run` socket paths, cgroup memory/CPU/PID ceilings, read-only filesystem protections and hard lifetime. The API sends only media type and base64 evidence bytes and receives one normalized validity byte.
- [x] Added a dedicated-host systemd journald profile example with `Storage=none` and forwarding disabled. It is host-wide and must never be applied to the shared TradeMate host.
- [x] Added `systemd-analyze verify` syntax validation to the verification-platform CI job. The current reference units also pass a local `systemd-analyze verify` check on systemd 257; validation against the selected Amazon Linux 2023 systemd build remains pending.
- [ ] Validate the socket/service/journald profiles on the exact approved AWS AMI/systemd version, verify no syslog/CloudWatch/remote log collector captures service or request data, and test per-request cgroup/network isolation. The reference units have not been installed.
- [ ] Install and qualify the systemd socket/cgroup profile on a separately approved AWS host. Validate unit syntax/version, socket permissions, PrivateNetwork/AF_UNIX behavior, per-request cgroup separation, memory/CPU/PID ceilings, process termination, peak RSS/native memory and two-instance load. The existing shared TradeMate host is not approved or sufficiently sized. The native rlimit helper does not replace cgroup controls. CI's IPv4/IPv6 `EPERM` probes verify syscall defense only, not the deployed namespace.
- [ ] Complete the remaining malformed/polyglot/decompression-bomb corpus and adversarial process-kill/load tests. Current CI coverage is a synthetic baseline, not an exhaustive format corpus or independent penetration test.
- [ ] Confirm worker/process termination and memory-pressure behavior under adversarial and peak-load tests.
- [ ] Do not add persistent abuse counters, abuse-event records, tenant-level history or metrics that retain request/identity data. Any non-retained operational signal requires a separate privacy/security review.
- [ ] Validate that 4xx/5xx responses, access logs, WAF events and edge diagnostics do not capture request bodies or sensitive headers.
- [x] Service HTTP timeouts are bounded at 10 seconds for headers, 30 seconds for complete request receipt and 5 seconds for keep-alive; rejected requests close their connection after the error response rather than draining attacker-controlled bodies. Regression tests assert these server settings and the close behavior.

## 4. Provider and evidence safety

- [ ] For each provider/country/product route, obtain signed contract, legal basis, DPA, subprocessors, data-location/transfer approval, retention/deletion terms and security review.
- [ ] Confirm exact product coverage, supported document types, evidence constraints, jurisdiction, service region, outage behavior and escalation path.
- [ ] Perform complete file parsing and safe decoding before provider calls. Signature sniffing is only an early filter; reject malformed, truncated, polyglot, decompression-bomb and policy-incompatible files.
- [x] Run production OCR in a dedicated child OS process with bounded evidence-only IPC, capped output, discarded stderr, a 12-second parent deadline/SIGKILL and a 256 MiB V8 heap ceiling. This is not a full decoder sandbox or per-process CPU/native-memory limit.
- [ ] Add/verify container/cgroup resource limits for the parser process, full-format decoder validation, malformed/polyglot/decompression-bomb tests and adversarial process-kill/load tests. Keep parser errors generic and ensure they cannot echo input bytes or identifiers.
- [ ] Run provider adapter contract tests proving validation-before-call, normalized allowlisted outputs, generic exception mapping, no logging/persistence, no retained request/response references and buffer/reference cleanup.
- [ ] Use only provider-approved sandbox credentials and synthetic fixtures after explicit approval. Never put real identity evidence in development, CI or benchmark fixtures.
- [ ] Keep each country/product route disabled until its own approval record and tested adapter are present.

## 5. Biometric and document-engine qualification

- [ ] Require a reviewed synthetic corpus and documented provenance for every benchmark fixture.
- [ ] Record artifact hashes, exact model/code versions, training-data provenance, commercial rights and dependency licenses.
- [ ] Qualify document authenticity against document-specific tampering, template and security-feature signals; generic image forensics is not ID authenticity.
- [ ] Qualify face match using approved biometric metrics, including false match/non-match rates, subgroup analysis, operating thresholds and manual-review policy.
- [ ] Qualify presentation-attack detection/liveness using bona fide and attack presentation classes, attack instruments, APCER/BPCER and independent evaluation where required.
- [ ] Validate image quality, device/camera variation, lighting, pose, occlusion, age range and supported document coverage.
- [x] Implemented a production startup/request-scope gate binding each stage to its engine version, exact artifact digest, commercial-license evidence, independent evaluation, lawful corpus provenance, approved metric thresholds, sample counts, legal/privacy approval, country/product/evidence scope and expiry.
- [ ] Independently verify the referenced reports/approvals, qualify actual authenticity/face-match/liveness engines and complete representative evaluation; the code gate does not itself certify the evidence.
- [ ] Do not mark any engine production-ready based solely on unit tests, synthetic-only benchmark results or a single synthetic OCR fixture.
- [ ] Obtain legal/privacy review for biometric processing and any cross-border processing before enabling the relevant product.

## 6. AWS and Cloudflare deployment controls

- [ ] Approve the target AWS account, region, network design, compute service, ingress, egress and service ownership before provisioning.
- [x] Completed a read-only staging-host preflight on 30 November 2026: the existing EC2 host is `t3.small` (2 vCPU / 2 GiB), Amazon Linux 2023, SSM online, with TradeMate API, exchange-feed, Cloudflare Tunnel and self-hosted GitHub runner active. No Docker runtime is installed.
- [x] Confirmed Node 24.22.1 and npm 11.19.1 are already installed as `/usr/bin/node-24` and `/usr/bin/npm-24`; the global alternatives remain on Node 22.23.4/npm 10.9.9. Use the explicit Node 24 binaries for Metadusk and do not change global alternatives used by TradeMate services.
- [ ] Do not add retained CloudWatch memory/pressure metrics under Option A. Qualify peak RSS/native/WASM use using synthetic, non-retained test runs and ephemeral process inspection only. The shared host has no CWAgent memory metrics; the available-memory observation was a single snapshot, not a capacity guarantee.
- [ ] Because Docker is not installed, choose and approve a native systemd deployment profile before staging. Do not share the existing 2 GiB host with Metadusk until the 768 MiB CI limit, existing service/runner usage and required operational headroom have been validated together. No new instance or paid compute is approved by this checklist.
- [ ] Use least-privilege IAM roles and workload identity; no long-lived access keys in images, repository files or CI logs.
- [ ] Store only operational secrets in an approved secret manager. Identity evidence and provider payloads are never secrets to be archived there.
- [x] Pin both build/dependency stages to Node 24.22.3 Bookworm-slim index digest `sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530`. The runtime uses signed Google Distroless Node 24 Debian 12 digest `sha256:14d42e2511532589a7c7e01a753667a74fcc96266e137e8125006b87b0c32d0a`; the exact Node 24.22.3 binary is copied from the pinned Bookworm builder. The runtime overlays current patched Debian Bookworm `libssl3` package version `3.0.22-1~deb12u2` or later. CI verifies the Distroless keyless signature and exact runtime version.
- [x] Generate SPDX 2.3 dependency SBOMs for the verification service, SDK and CLI in CI. Latest artifact: `metadusk-dependency-sboms` from run `46458006820`, SHA-256 `10192c9a9e664bc111450d01668648e44cc572df52ffd6ee8afbf7d2da148f90`, 14-day retention.
- [x] Generate an SPDX 2.3 container-image SBOM and run Trivy OS/application vulnerability scanning with HIGH/CRITICAL failure threshold. The latest scan passed in run `46458006820` without suppressing findings. The `metadusk-image-sbom` artifact has SHA-256 `b32122f54a5cfdfda6652917e851f3aeaaa22d3ddd3f4b88235811b8571f2126`.
- [x] Generate and independently verify GitHub provenance attestations for the exact scanned image archive and its SPDX SBOM using `gh attestation verify`. The `metadusk-image-security` artifact contains the image archive; its SHA-256 is `504f040276128771a651c2f4be524f120a8cd10eae26ef81c0aaa06e4bb94875`. The SPDX SBOM file SHA-256 is `97127078dd0c6ed38c7f35e8cfd331f639a601eeb89b8f8be90205e6f8167e95`. Artifacts expire 14 December 2026. This is CI provenance, not a protected production release.
- [x] CI runs the service as non-root with a read-only filesystem, 32 MiB noexec/nosuid tmpfs, 768 MiB hard memory ceiling with swap disabled, one CPU, 128-PID limit, all Linux capabilities dropped, no-new-privileges and core dumps disabled. The service Node heap is capped at 256 MiB; the OCR child heap is independently capped at 256 MiB.
- [ ] Apply equivalent or stricter cgroup/container resource limits in the selected AWS runtime and validate peak RSS, native/WASM memory and kill/recovery behavior under adversarial load. CI limits do not automatically configure production.
- [x] Build and smoke-test the non-publishing service container in CI with a non-root user, read-only filesystem, bounded tmpfs, CPU/memory limits, health/readiness and catalogue checks; verify the unconfigured verification endpoint fails closed. Synthetic parser qualification, dual-stack network-denial probes and post-load memory checks passed in run `46463387045` on head `1fda532e83c99a41b282ed2f9caf6f959188383e`. The image remains a CI artifact only; it was not published or deployed.
- [ ] Restrict outbound traffic to approved issuer/JWKS and contracted provider endpoints; review DNS, TLS and egress allowlists.
- [ ] Do not add Metadusk-specific Cloudflare Workers, Durable Objects, bindings, secrets, rate-limit rules or routing under Option A. Any future edge feature must be proven not to retain counters, request content or identity data and separately approved.
- [ ] If Cloudflare is ever approved for Metadusk traffic, verify cache bypass and prove no request or response evidence is cached or retained before use.
- [ ] Separate staging and production accounts/credentials and prevent staging tokens/providers from authorizing production routes.
- [ ] Do not deploy through Render. No Render resources or deployment path are part of this plan.

## 7. No-persistence operations and incident readiness

The accepted Option A policy prohibits retained logs, traces, metrics, analytics, request correlation records, audit/history records, durable counters, crash/error reporting, backups and operational event stores. Do not add observability products or edge rate-limit counters that retain identity-linked or request-derived state.

- [ ] Verify at every layer that request bodies, evidence bytes, MRZ/OCR text, bearer tokens, tenant/subject identifiers and provider responses are not captured in logs, traces, metrics labels, analytics, WAF diagnostics, crash dumps or support tooling.
- [ ] Keep only bounded process-local concurrency/rate controls in volatile memory; they reset on restart and are not fleet-wide quotas. Do not add a database, cache, queue, Durable Object, durable nonce, idempotency store or retained counter to improve these controls.
- [ ] Document the resulting operational limitation: there is no request-level forensic history, durable replay prevention, per-request tracing, retained SLO series or guaranteed fleet-wide abuse counter. Do not claim those capabilities.
- [ ] Test live health/readiness and fail-closed behavior without recording request or identity data. Any platform-level health signal must be reviewed to ensure it does not retain identity-derived information.
- [ ] Prepare incident procedures that rely on controlled configuration changes, issuer/provider notifications and external evidence supplied without customer identity data. Do not create incident records containing tokens, identity evidence, subject references or provider payloads.
- [ ] Test kill-switch, deployment rollback and image rollback using synthetic fixtures only; no identity-data backup or replay path is permitted.
- [ ] Obtain independent security review of the no-persistence boundary and the operational trade-offs before production approval.

## 8. Go/no-go record

Production launch requires all of the following, recorded and explicitly approved:
- [ ] Product owner approval of headless/stateless scope and attribution.
- [ ] Security approval of issuer, gateway controls, runtime hardening, logging and incident response.
- [ ] Legal/privacy approval of the exact country, product, provider, lawful basis, DPA and transfers.
- [ ] Provider approval and successful sandbox/contract tests for the exact route.
- [ ] Document/biometric engine qualification for every enabled stage, or explicit exclusion of unsupported checks.
- [ ] CI green on the exact release commit, independent code review and signed artifact provenance.
- [ ] Configure and verify branch protection requiring pull requests, independent CODEOWNERS review, the verification-platform security workflow as a required check, and restrictions on force-push/deletion. The CODEOWNERS file alone does not enforce review; no branch-protection change has been made.
  - **Observed 30 November 2026:** GitHub reports `main` as `protected: false` with protection disabled. This is an active release blocker. No branch-protection/ruleset change has been applied.
- [ ] Verify GitHub private vulnerability reporting is enabled and test the private reporting route; `SECURITY.md` documents the intended process but does not prove the repository setting is enabled.
  - **Status:** not independently verified; do not assume private reporting is enabled.
- [ ] Explicit deployment authorization for the target AWS and Cloudflare environments.

**Current release posture:** engineering foundation only. No production issuer, provider, route, model qualification or infrastructure deployment is implied by this checklist. Until all applicable gates are checked and approved, keep verification execution disabled in production.


## 9. Security work packages and evidence references

The following engineering documents define the remaining procedures and acceptance criteria. They do not represent completed exercises or approvals.

- Production parser/API network separation, cgroup v2 limits, seccomp, systemd restrictions, IPC, and qualification evidence: `docs/verification-platform/production-runtime-isolation-design.md`.
- Issuer onboarding, signing-key rotation and compromise response: `docs/verification-platform/issuer-key-security-runbook.md`.
- Provider contracts, no-retention review, adapter contract tests and route activation: `docs/verification-platform/provider-adapter-security-qualification.md`.
- Independent penetration testing, document authenticity, face-match, liveness/PAD and operational exercises: `docs/verification-platform/independent-assurance-plan.md`.

### Supply-chain evidence status

- [x] Dependency SBOMs for verification service, SDK and CLI generated as SPDX 2.3 and uploaded with 14-day retention. Latest artifact `metadusk-dependency-sboms` is from workflow run `46458006820`, SHA-256 `10192c9a9e664bc111450d01668648e44cc572df52ffd6ee8afbf7d2da148f90`.
- [x] Build/dependency stages use pinned Node 24.22.3 Bookworm-slim index digest `sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530`. The runtime uses signed Google Distroless Node 24 Debian 12 digest `sha256:14d42e2511532589a7c7e01a753667a74fcc96266e137e8125006b87b0c32d0a`; the exact Node 24.22.3 binary is copied from the pinned Bookworm builder. The runtime overlays the current patched Debian Bookworm `libssl3` package, and the build fails unless its version is at least `3.0.22-1~deb12u2`. CI verifies the Distroless keyless signature and exact runtime Node version.
- [x] Container image SPDX 2.3 SBOM generated and Trivy OS/application HIGH/CRITICAL gate passed without suppressing findings in workflow run `46458006820`. The `metadusk-image-sbom` artifact SHA-256 is `b32122f54a5cfdfda6652917e851f3aeaaa22d3ddd3f4b88235811b8571f2126`.
- [x] GitHub provenance attestations generated and independently verified for the exact scanned image archive and its SPDX SBOM using `gh attestation verify`. The `metadusk-image-security` artifact contains the image archive; its SHA-256 is `504f040276128771a651c2f4be524f120a8cd10eae26ef81c0aaa06e4bb94875`. The SPDX SBOM file SHA-256 is `97127078dd0c6ed38c7f35e8cfd331f639a601eeb89b8f8be90205e6f8167e95`. These artifacts expire 14 December 2026.
- [ ] Production image digest, deployment manifest and release SBOM tied together by a protected release process. No image has been published by these CI jobs.

### Production controls still not qualified

- [ ] Separate parser network namespace and cgroup from API; no-network, seccomp and filesystem isolation verified on the selected AWS runtime.
- [ ] AWS API egress allowlist, metadata-service denial, DNS rebinding and redirect tests.
- [ ] Edge body-size/framing and sensitive-header/body non-capture qualification without introducing retained counters or telemetry.
- [ ] Issuer rotation and compromise exercises with a real approved issuer in a non-production environment.
- [ ] Provider-specific contracts, no-retention guarantees, legal/privacy approvals and synthetic sandbox contract tests.
- [ ] Independent document authenticity, face-match and liveness/PAD evaluation for each enabled product/country/document scope.
- [ ] Independent penetration test, remediation retest and security sign-off.
- [ ] Operational incident, outage, rollback and no-persistence exercises.

Do not check an item merely because its design, code gate or CI job exists. Check only after the required evidence has been reviewed and accepted.
