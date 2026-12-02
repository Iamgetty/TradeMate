# Metadusk Identity Service

Standalone, provider-neutral service boundary. It must not depend on TradeMate sessions, users, organizations or database tables.

## Product boundary: headless API only

Metadusk Identity has no customer-facing UX. It does not host dashboards, login screens, verification forms, consent screens, onboarding flows, widgets or end-user portals.

Every installer/integrator must build, test and prepare its own customer-facing interface before integrating Metadusk Identity. The integrator owns forms, consent collection, document/biometric capture, progress and error states, branding, accessibility and result presentation.

The integrator's frontend calls its own backend; that backend calls Metadusk Identity server-to-server. Never expose a Metadusk Identity credential or other server secret in browser/mobile code.

The only bundled customer-facing visual asset is the compact verification watermark:
- Metadusk Identity brand mark (final artwork pending).
- **Verified by Metadusk Identity**
- **Powered by Metadusk Inc.**

The watermark is attribution only, not a certification or verification result. The integrator controls placement and may display it only alongside the corresponding successful verification outcome. Final artwork and the installable asset remain outstanding.

## Stateless data handling

Metadusk Identity receives identity information, reads/processes it transiently in memory to perform the requested check, returns a normalized result, and discards the submitted information. It never saves identity details, documents, biometrics, government identifiers, end-user credentials or raw provider responses.

No database, persistence adapter, persistent key/tenant/entitlement registry, evidence/result cache, durable queue, file/object storage, or other durable operational store is permitted. A bounded process-memory cache of public JWKS keys is used only for issuer signature validation; it contains no identity evidence or tenant records. Sensitive values must not be written to logs, traces, analytics, metrics labels or error reports. Minimize in-memory lifetime/copies and clear mutable buffers where practical; do not claim guaranteed physical memory erasure.

## Local development

Requires Node.js 24 or later. The synthetic OCR qualification fixture also uses ImageMagick and the DejaVu Sans Mono font; on Ubuntu install them with `sudo apt-get install imagemagick fonts-dejavu-core`.

```sh
npm ci
npm run typecheck
npm test
npm start
```

The service listens on `0.0.0.0:8080` by default. Set `PORT` and `HOST` to override.

### Runtime configuration and single-instance mode

The executable now composes its OIDC validator and country coverage registry from two explicit JSON environment variables:

- `METADUSK_OIDC_ISSUERS_JSON`: an array of HTTPS issuer, audience and JWKS URI allowlists.
- `METADUSK_COVERAGE_REGISTRY_JSON`: the validated metadata-only country/product coverage registry.

Both must be supplied together. Invalid or partial configuration stops startup. The bootstrap deliberately registers **zero provider adapters**; configuration alone cannot approve a provider or make a country route live. The `/health/verification-ready` endpoint returns 503 until at least one fully approved live coverage entry is backed by an enabled, compatible adapter. The ordinary `/health/ready` endpoint continues to report process/catalogue readiness separately.

The `process-local-single-instance` setting selects bounded process-local defense-in-depth controls only; it does not enforce or verify a single-instance topology. It is for development and tests only. Under the accepted strict no-persistence decision, every production verification POST returns HTTP 503 with `verification_disabled_by_no_persistence_policy`, even if issuer, coverage, adapters or an external shared-control object are supplied. Production verification readiness also remains 503.

No database, cache, queue, object storage, log store, Durable Object or other persistent operational state is introduced by this bootstrap.

### Production evidence parser isolation

Production requires `METADUSK_PARSER_SOCKET=/run/metadusk-evidence-parser/parser.sock`. The API sends only media type and base64 evidence bytes over a filesystem AF_UNIX socket and receives a one-byte structural-validation result. Production fails closed if this socket is not configured; it does not fall back to an inline child process. The explicit `METADUSK_PARSER_ALLOW_INLINE_CHILD=true` override is reserved for local development and CI smoke tests.

Reference systemd units are provided in `deploy/systemd/`. The socket unit uses `Accept=yes` with at most two concurrent connections; each request starts a distinct parser service instance with a private network namespace, AF_UNIX-only address family, dedicated cgroup resource limits, read-only filesystem protections and a hard four-second lifetime. The service launches the existing native parser helper, which applies per-process rlimits, closes inherited descriptors, passes only `LANG=C` and `TZ=UTC` to Node, and installs seccomp before running PDF.js/JPEG/PNG structural validation.

These units are deployment templates, not an approved or deployed configuration. The selected AWS host must be separately approved and sized; the shared TradeMate staging host must not be used. Validate systemd version, socket permissions, cgroup v2 enforcement, no-network behavior, parser termination and peak memory under synthetic adversarial load. The host's journald configuration must also satisfy strict no-persistence (volatile-only, no remote forwarding); unit stdout is the IPC response and stderr is discarded, but systemd manager lifecycle records may otherwise remain.


## Intended minimal HTTP surface

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | Readiness, including catalogue availability |
| GET | `/v1/products` | Discover separately selectable products |
| GET | `/v1/products/:product/versions` | Discover releases for one product |
| POST | `/v1/products/:product/verifications` | Authenticated transient verification request/response; production is disabled by the strict no-persistence release gate |

Tenant provisioning, persistent API-key create/revoke, durable verification acceptance, outbox delivery and repository-backed authorization are not part of the approved runtime.

## Developer SDK

The server-side TypeScript package `@metadusk/identity-sdk` provides product discovery, version discovery and verification request methods. It requests a short-lived bearer token for each API call, does not cache credentials and does not automatically retry verification requests. It must be used only from the integrator's backend, never browser/mobile code.

## Current implementation status

Persistence-oriented tenant provisioning, API-key lifecycle, verification acceptance, repository contracts and outbox modules have been removed from the service package. The active build contains no persistence adapter or database integration.

The active runtime includes an authenticated POST verification route, a signed-claim tenant/product/scope gate, bounded evidence request validation and an in-memory verification executor. In non-production environments the route requires an explicit OIDC validator, approved coverage registry and provider adapter runtime. In production it always returns 503 under the accepted no-persistence policy. No live provider, approved production country route or production issuer configuration is currently established.

Authenticated verification requests also use process-local defense-in-depth limits: 60 requests per 60 seconds per tenant, plus at most 32 in-flight executions globally and two per tenant by default. Capacity is held only during request processing and released on every exit path. These controls are per process, reset on restart and do not provide distributed tenant quotas, fleet-wide concurrency or durable replay prevention. Production verification remains disabled rather than pretending these controls provide those guarantees.

Verification requests accept bounded base64 evidence in memory only: maximum four evidence items, 5 MiB each and 10 MiB total; the HTTP body is capped at 14 MiB. The initial request contract covers KYC (government ID, face match and liveness), KYB (business registration/ownership) and biometric checks. Other catalogue products remain proposals without request/provider implementations. Responses use `Cache-Control: no-store`; request-body buffers are cleared where practical and evidence references are discarded after execution. Request bodies, authorization headers, identity values and raw provider responses must never be logged. Managed runtimes do not guarantee physical memory erasure.


### Strict no-persistence abuse-control decision

The product owner selected Option A: retain strict no-persistence. The former `DistributedAbuseControl` interface has been removed. Do not introduce shared counters, nonce registries, concurrency leases, databases, SQLite-backed Durable Objects, caches, durable queues or retained abuse-event records.

The service retains only bounded process-local rate and concurrency controls as defense-in-depth. They reset on process restart and cannot enforce fleet-wide quotas, cross-instance concurrency or durable replay prevention. Production verification POST requests fail closed with `verification_disabled_by_no_persistence_policy` even if runtime configuration or an injected shared-control object is present. The production verification-readiness endpoint also remains blocked. Health and read-only catalogue endpoints remain available.

A recursive inspection of the current feature branch found no Metadusk Durable Object implementation, Wrangler manifest or Worker binding. The Cloudflare account preflight found no Metadusk Durable Object namespace. No Cloudflare/AWS shared abuse-control service, paid infrastructure or production configuration is approved.

A non-publishing Docker build is available with `apps/verification/Dockerfile`. CI smoke-tests the image as a non-root user with a read-only root filesystem, bounded tmpfs, CPU/memory limits, health/readiness and catalogue checks, and confirms that an unconfigured verification request returns 503. The image is not published or deployed.

PNG preflight verifies chunk CRCs, header fields, data-chunk ordering, scanline filters and termination; JPEG preflight validates supported frame/scan headers and dimensions. Both run in a disposable evidence-only child process with a 3-second deadline, 128 MiB V8 heap ceiling and at most two concurrent parser children per service process. PDF documents are parsed with pinned PDF.js 6.5.438 in the same child process: page count, operator count and text-item count are bounded, and JavaScript actions, attachments and interactive forms are rejected. The child is killed on deadline and its stderr is discarded. This is process separation and a V8 heap bound, not a complete OS sandbox: native allocations and CPU still require container/cgroup limits, and approved provider adapters must still perform provider-specific decoding and document authenticity checks. The passport OCR stage remains separately isolated with its own 12-second deadline and 256 MiB V8 heap ceiling.

A qualification record template for document authenticity, face match, liveness and OCR is available at `../../docs/verification-platform/engine-qualification-template.md`. Production native-engine startup now fails closed unless all four stages carry matching engine IDs/versions and exact artifact digests plus current independent-evaluation, commercial-license, legal/privacy, corpus-provenance, approved-threshold, sample-count and scope evidence. Each request is also checked against the qualified country/product/evidence scope and record expiry. The gate validates evidence metadata and approved metric thresholds; it does not independently audit referenced reports or select acceptable thresholds. Synthetic-only tests are not production engine qualification.

## Native verification pipeline (initial integration)

An opt-in native multi-stage orchestration path is now available for KYC `face_match` requests when four local stage engines are injected into the runtime:

1. document detection / OCR stage
2. document authenticity stage
3. face matching stage
4. liveness stage

Native execution is subject to the same live country/product coverage registry and all five approval gates as provider-backed execution; the native branch cannot bypass jurisdiction or route approval. Its result carries the approved country policy version. The pipeline runs sequentially, returns each stage as an independent normalized check, aggregates conservatively (all stages must pass for an overall pass), rejects incomplete/duplicate stage configuration and clears mutable evidence/subject references on success and failure. A stage cannot report `verified` with an empty or unrelated reason list: document detection must return `DOCUMENT_VALID`, document authenticity `DOCUMENT_AUTHENTICITY_CONFIRMED`, face matching `FACE_MATCH`, and liveness `LIVENESS_CONFIRMED`; contradictory negative signals invalidate a claimed pass. It is an orchestration contract, not a complete identity decision: a local passport MRZ OCR/parser stage is now available, but no document-authenticity model, face-comparison model or liveness model is bundled. Production use is not enabled. Safe decoding/isolated processing and independently qualified authenticity, face and liveness engines remain required.



### Passport MRZ processing

The service now includes an ICAO TD3 passport MRZ parser and a document-detection stage adapter. The parser validates the four MRZ check digits, validates birth-date and expiry-date calendar fields, and extracts TD3 fields transiently; the adapter emits only allowlisted reason codes/outcomes and never returns parsed personal fields. The local Tesseract.js adapter supplies the OCR text extractor. MRZ parsing does not prove document authenticity, validate physical security features, or establish government-record identity.


### Local OCR engine (initial implementation)

A local Tesseract.js 7 engine adapter performs English OCR against the submitted government-ID front image in a per-request worker. It accepts JPEG/PNG only (Tesseract.js does not support PDF input), validates JPEG/PNG signatures and header dimensions before decoding, caps each image at 5 MiB, 4096 pixels per dimension and 12 megapixels, applies a 10-second deadline across worker startup and OCR, restricts recognition to the MRZ character set and the lower 40% of the image (the expected TD3 MRZ region), limits OCR text to 256 characters, disables trained-data caching, suppresses engine logging, clears the mutable image buffer and terminates the worker on every path. The OCR adapter is independently injectable and covered by synthetic worker tests.

The built-in Tesseract factory accepts only an absolute local `runtime-assets.json` path plus its independently pinned SHA-256 digest. The manifest pins the Tesseract.js 7 native Node worker entrypoint, the language directory containing `eng.traineddata.gz`, and the complete Tesseract.js-core 7 directory. `corePath` is a directory, never a single `.wasm.js` file. The asset packager requires Tesseract.js and Tesseract.js-core 7.0.0 from the npm-locked dependency tree, accepts the English LSTM trained-data package `@tesseract.js-data/eng@1.0.0` from the npm-locked build dependency tree, verifies its computed SHA-256, copies the complete core package (including WASM and SIMD/relaxed-SIMD variants), hashes every packaged file and writes the manifest. At worker startup the adapter verifies the pinned manifest digest, exact file inventory, and SHA-256 of every file before loading Tesseract. Remote URLs and implicit CDN fallback are not used. Injected worker factories remain available for deterministic unit tests.

Package the offline runtime with `npm run package:ocr-assets` after setting absolute local paths in `METADUSK_TESSERACT_CORE_SOURCE` (the locked `node_modules/tesseract.js-core` directory), `METADUSK_TESSERACT_ENG_SOURCE` (the local `node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz` file), and `METADUSK_TESSERACT_ASSET_OUTPUT`; also set `METADUSK_TESSERACT_ENG_SHA256` to the SHA-256 of that lockfile-verified package file. The Node-specific worker is resolved from the locked `tesseract.js` package; the packager pins and hashes its Node entrypoint rather than using the browser-only `worker.min.js`. The command does not download assets. It writes `runtime-assets.json` and prints `METADUSK_TESSERACT_ASSET_MANIFEST_SHA256`; pin that digest in deployment configuration and pass it with the manifest path as `runtimeAssets`. Tesseract.js and its core package are Apache-2.0; the pinned English trained-data package is MIT. Preserve the dependency license notices in the shipped build.

An opt-in real-engine qualification test is available as `test/local-tesseract-real-engine.test.mjs`. It runs only when `METADUSK_TESSERACT_QUALIFICATION=1` is set and uses a generated high-contrast PNG containing two non-personal 44-character synthetic lines. It requires `METADUSK_TESSERACT_ASSET_MANIFEST_PATH` and `METADUSK_TESSERACT_ASSET_MANIFEST_SHA256`. The test asserts exact OCR output and never prints recognized text. The local `npm test` suite skips this test unless a dedicated qualification environment explicitly enables it. The verification-platform GitHub Actions workflow packages the lockfile-pinned local runtime assets and runs this real-engine qualification explicitly against the synthetic fixture matrix. This remains a deterministic synthetic smoke/quality check, not real-world document OCR accuracy certification.

The synthetic native-engine benchmark contract is exercised by `test/native-engine-benchmark-contract.test.mjs` as part of `npm test`. It checks positive and negative reason-code requirements independently for document detection, document authenticity, face match and liveness, plus fail-closed contradictory/unknown signals and best-effort fixture-buffer cleanup. These are adapter-contract tests only; they do not qualify or implement any of the three missing production engines.

This is an initial passport-MRZ OCR path, not general-purpose ID extraction. The adapter does not upload identity images to an OCR provider. The OCR result is only input to MRZ parsing and does not establish document authenticity. The other three pipeline stages must still be supplied by independently qualified engines. CI now exercises the real pinned WASM and English model assets against four deterministic non-personal synthetic MRZ quality variants (baseline, reduced resolution, reduced contrast and mild blur) and asserts exact output. That is a working-engine smoke qualification, not accuracy certification for real documents. Full decoder isolation, production model qualification, expanded OCR evaluation across varied synthetic image quality/orientation/lighting, and deployment of the reviewed immutable asset manifest remain release gates. Automated unit tests also exercise checksum validation with synthetic files.
