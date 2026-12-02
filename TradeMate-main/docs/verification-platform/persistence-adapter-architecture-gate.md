# Metadusk Identity stateless architecture decision

**Status: Accepted product requirement — supersedes the former persistence-adapter proposal.**

## Decision

Metadusk Identity is a stateless verification platform. It receives identity information, reads and processes it temporarily in memory, performs the requested verification against an approved source/provider, returns a normalized result, and discards the submitted information. It must never save identity details, identity documents, biometrics, government identifiers, end-user credentials or raw provider responses.

Temporary in-memory processing is explicitly permitted and necessary to perform verification. Persistent or durable retention is not. Metadusk Identity must not require or introduce a database, persistence adapter, persistent operational store, or other durable storage layer to perform verification.

This is a product boundary, not a temporary infrastructure deferral.

## Non-requirements

The following are explicitly out of scope:

- Database selection, provisioning, schemas, migrations, repositories or persistence adapters.
- Durable tenant, membership, entitlement, verification-request, idempotency, audit or outbox records.
- Database-backed transactions, uniqueness constraints, leases, queues or retry state.
- Storage of identity documents, biometrics, government identifiers, raw provider payloads or end-user credentials.
- Backups, database recovery objectives, database residency design or database operations.

Do not reopen these items as engineering gates unless the product owner explicitly changes this decision.

## Runtime and data handling

The intended lifecycle is: **receive → read → verify → return result → discard**.

- Receive only the identity information and consent/attestation needed for the requested check.
- Read and inspect the submitted information transiently in process memory; perform the verification using an approved identity source/provider.
- Return a normalized verification outcome to the integrating application. Do not return or echo unnecessary identity details or raw provider payloads.
- Discard request evidence, submitted identity details, credentials and raw provider responses after processing. Never write them to disk, databases, logs, traces, analytics, caches, durable queues or error reports.
- Minimize the lifetime and copies of sensitive values in memory; clear mutable buffers where practical. Do not claim guaranteed physical memory erasure from a managed runtime.
- Keep logs and diagnostics free of personal data, identity evidence, secrets and raw provider payloads.
- Do not claim durable idempotency, replay protection, audit retention, key revocation or asynchronous delivery unless implemented through an explicitly approved stateless mechanism.
- Any credential/authentication design must be compatible with stateless verification. Prefer short-lived, cryptographically verifiable credentials/tokens where appropriate; do not silently add a database or persistent key registry.
- If a proposed feature cannot meet its security or reliability requirements without durable storage, document the limitation and obtain product-owner approval rather than adding storage.

## Existing code and documentation

Some domain primitives and repository abstractions in this PR were drafted around transactional persistence (tenant provisioning, membership, durable idempotency, audit records and outbox processing). They are not authorization to build a database-backed product. Reassess those primitives against this decision:

1. Remove or isolate database/persistence-only flows that are not needed by the stateless product.
2. Keep only capabilities that can be delivered safely without durable storage.
3. Update tests and API contracts so they do not imply persistence, durable replay guarantees or retained records.
4. Do not implement a production persistence adapter or provider-specific durable outbox.

## Explicit guardrails

No database, D1, RDS, DynamoDB, Aurora, PostgreSQL, S3/R2 bucket, durable queue, schema, migration, persistence service, or storage infrastructure may be introduced for Metadusk Identity under this decision.

No AWS organization policy, Cloudflare account setting, deployment, route, binding, secret or infrastructure change is authorized by this document.

## Review acceptance

A change is aligned only when:

- The verification request is processed without a durable storage dependency.
- Identity information may be processed transiently in memory for the requested check, but no identity detail, document, biometric, government identifier, end-user credential or raw provider payload is saved or retained after processing.
- Logs, errors and telemetry contain only approved non-sensitive operational metadata.
- Authentication and authorization do not introduce an implicit database dependency.
- API documentation and tests accurately describe the stateless guarantees and limitations.
- Any behavior that inherently requires durable state is excluded or explicitly approved as a product change.

