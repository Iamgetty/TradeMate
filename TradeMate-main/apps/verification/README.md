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
| POST | `/v1/products/:product/verifications` | Authenticated transient verification request/response; disabled unless an explicit issuer, coverage registry and approved adapter runtime is injected |

Tenant provisioning, persistent API-key create/revoke, durable verification acceptance, outbox delivery and repository-backed authorization are not part of the approved runtime.

## Developer SDK

The server-side TypeScript package `@metadusk/identity-sdk` provides product discovery, version discovery and verification request methods. It requests a short-lived bearer token for each API call, does not cache credentials and does not automatically retry verification requests. It must be used only from the integrator's backend, never browser/mobile code.

## Current implementation status

Persistence-oriented tenant provisioning, API-key lifecycle, verification acceptance, repository contracts and outbox modules have been removed from the service package. The active build contains no persistence adapter or database integration.

The active runtime now includes an authenticated POST verification route, a signed-claim tenant/product/scope gate, bounded evidence request validation, and an in-memory verification executor. The route returns 503 unless an explicit OIDC validator, approved coverage registry and provider adapter runtime is supplied. No live provider, approved production country route or production issuer configuration is currently established.

Verification requests accept bounded base64 evidence in memory only: maximum four evidence items, 5 MiB each and 10 MiB total; the HTTP body is capped at 14 MiB. The initial request contract covers KYC (government ID, face match and liveness), KYB (business registration/ownership) and biometric checks. Other catalogue products remain proposals without request/provider implementations. Responses use `Cache-Control: no-store`; request-body buffers are cleared where practical and evidence references are discarded after execution. Request bodies, authorization headers, identity values and raw provider responses must never be logged. Managed runtimes do not guarantee physical memory erasure.


## Native verification pipeline (initial integration)

An opt-in native multi-stage orchestration path is now available for KYC `face_match` requests when four local stage engines are injected into the runtime:

1. document detection / OCR stage
2. document authenticity stage
3. face matching stage
4. liveness stage

The pipeline runs sequentially, returns each stage as an independent normalized check, aggregates conservatively (all stages must pass for an overall pass), rejects incomplete/duplicate stage configuration and clears mutable evidence/subject references on success and failure. A stage cannot report `verified` with an empty or unrelated reason list: document detection must return `DOCUMENT_VALID`, document authenticity `DOCUMENT_AUTHENTICITY_CONFIRMED`, face matching `FACE_MATCH`, and liveness `LIVENESS_CONFIRMED`; contradictory negative signals invalidate a claimed pass. It is an orchestration contract, not a complete identity decision: a local passport MRZ OCR/parser stage is now available, but no document-authenticity model, face-comparison model or liveness model is bundled. Production use is not enabled. Safe decoding/isolated processing and independently qualified authenticity, face and liveness engines remain required.



### Passport MRZ processing

The service now includes an ICAO TD3 passport MRZ parser and a document-detection stage adapter. The parser validates the four MRZ check digits, validates birth-date and expiry-date calendar fields, and extracts TD3 fields transiently; the adapter emits only allowlisted reason codes/outcomes and never returns parsed personal fields. The local Tesseract.js adapter supplies the OCR text extractor. MRZ parsing does not prove document authenticity, validate physical security features, or establish government-record identity.


### Local OCR engine (initial implementation)

A local Tesseract.js 7 engine adapter performs English OCR against the submitted government-ID front image in a per-request worker. It accepts JPEG/PNG only (Tesseract.js does not support PDF input), validates JPEG/PNG signatures and header dimensions before decoding, caps each image at 5 MiB, 4096 pixels per dimension and 12 megapixels, applies a 10-second deadline across worker startup and OCR, restricts recognition to the MRZ character set and the lower 40% of the image (the expected TD3 MRZ region), limits OCR text to 256 characters, disables trained-data caching, suppresses engine logging, clears the mutable image buffer and terminates the worker on every path. The OCR adapter is independently injectable and covered by synthetic worker tests.

The built-in Tesseract factory fails closed unless the caller supplies absolute local filesystem paths for (1) `worker.min.js`, (2) a **core directory** containing all four Tesseract.js-core 7 JavaScript build variants, and (3) a language directory containing `eng.traineddata.gz`. `corePath` is a directory, not a path to an individual `.wasm.js` file. Remote URL paths are rejected and there is no implicit CDN fallback. Runtime configuration must also include SHA-256 digests for the worker, English trained data and all four core JavaScript variants. Before creating the worker, the adapter checks the filesystem layout and hashes every required file; a missing file, malformed digest or mismatch fails closed. The digest values must come from a reviewed, immutable deployment asset manifest—not be calculated and trusted from the same unverified files at runtime. Injected worker factories remain available for deterministic unit tests.

An opt-in real-engine qualification test is available as `test/local-tesseract-real-engine.test.mjs`. It runs only when `METADUSK_TESSERACT_QUALIFICATION=1` is set and requires an absolute path to a **synthetic, non-personal** PNG/JPEG fixture in `METADUSK_TESSERACT_FIXTURE_PATH`, local worker/core/language paths, and the reviewed SHA-256 values. The checksum environment variables are `METADUSK_TESSERACT_WORKER_SHA256`, `METADUSK_TESSERACT_ENG_SHA256`, `METADUSK_TESSERACT_CORE_WASM_JS_SHA256`, `METADUSK_TESSERACT_CORE_SIMD_WASM_JS_SHA256`, `METADUSK_TESSERACT_CORE_LSTM_WASM_JS_SHA256` and `METADUSK_TESSERACT_CORE_SIMD_LSTM_WASM_JS_SHA256`. The test verifies the real local engine produces two bounded TD3-shaped lines; it never prints recognized text. The default CI suite skips this test unless a dedicated qualification environment explicitly enables it.

This is an initial passport-MRZ OCR path, not general-purpose ID extraction. The adapter does not upload identity images to an OCR provider. The OCR result is only input to MRZ parsing and does not establish document authenticity. The other three pipeline stages must still be supplied by independently qualified engines. Full decoder isolation, production model qualification, synthetic-fixture OCR accuracy evaluation against the actual WASM/model assets, and deployment of the reviewed immutable asset manifest remain release gates. Automated unit tests exercise checksum validation with synthetic files; they do not substitute for a real-engine OCR qualification run.
