# Metadusk Verification integration for TradeMate

**Status:** implementation specification; no provider credentials, external calls, database changes or deployments are included in this document.

## Decision

TradeMate will replace Persona with the Metadusk Verification Platform as its first-party KYC/KYB service.

The integration is split across two related but distinct Metadusk capabilities:

- **Metadusk Identity (DII):** authentication and access infrastructure — account identity, sign-in, sessions, MFA and authorization.
- **Metadusk Verification Platform:** verification workflows — KYC, KYB, document authenticity, selfie/face match, liveness, evidence review, case decisions and ongoing re-verification.

TradeMate consumes verification outcomes from the Verification Platform. A successful DII login must never be treated as a KYC/KYB pass.

Metadusk Identity is a headless, developer-installed platform with a CLI/SDK and server-to-server API; TradeMate should integrate from its backend, not embed an Identity runtime or private SDK credentials in the browser. The Verification Platform is a distinct service boundary in the Metadusk identity/compliance product family. Keep its KYC/KYB case engine, evidence handling and decision workflow separate from DII authentication and authorization. The current DII verification endpoint is not yet a production-ready substitute for a KYC/KYB provider; its readiness remains gated until runtime, issuer, jurisdiction coverage and provider adapters are configured.

## Target architecture

```text
TradeMate web client
   | authenticated request; no provider secrets
   v
TradeMate API
   | create / retrieve verification case (server-to-server)
   v
Metadusk Verification API
   | hosted, short-lived verification session
   v
User's browser
   | document + selfie/liveness capture
   v
Metadusk Verification Platform
   | signed, replay-protected webhook
   v
TradeMate API
   | persist normalized status + audit event
   v
TradeMate account / organization verification state
```

TradeMate remains the system of record for its own account and organization permissions. Metadusk is the system of record for the verification case and its evidence. TradeMate stores only the minimum normalized result and opaque case/evidence references needed for audit and support; raw identity documents and biometric payloads remain in the Verification Platform unless a separately approved lawful requirement says otherwise.

## TradeMate user journeys

### Individual KYC

1. An authenticated user starts verification from the TradeMate profile/verification screen.
2. TradeMate checks whether an active case already exists and whether a new case is permitted.
3. TradeMate API creates or resumes an individual KYC case using a stable TradeMate subject reference and a server-selected policy/jurisdiction.
4. Metadusk returns a short-lived hosted-session URL. TradeMate validates HTTPS and the configured Metadusk origin before redirecting.
5. The user completes the required steps on the hosted Metadusk flow.
6. Metadusk sends signed case events to TradeMate's webhook endpoint.
7. TradeMate verifies the signature against the exact raw request body, checks timestamp/replay window, deduplicates the event, fetches the canonical case state server-to-server and updates the local normalized status.
8. The UI displays only the state confirmed by TradeMate's API.

### Organization KYB

1. An Alpha-mode organization owner or authorized administrator starts organization verification.
2. TradeMate creates a KYB case tied to the TradeMate organization ID, not merely the initiating user's ID.
3. Metadusk collects legal-entity details, registration evidence, representative authority and beneficial-owner/director information as required by the selected jurisdiction and risk policy.
4. Where required, related individuals receive separate KYC cases linked to the organization case.
5. TradeMate applies organization permissions only after the required KYB and representative/UBO checks reach an accepted state.

## Provider-neutral TradeMate adapter

Replace the Persona-specific integration with a provider boundary such as `VerificationProvider`. The first implementation will have one provider: Metadusk. Keep the interface provider-neutral to avoid binding TradeMate's domain model to one vendor.

Required operations:

- `createIndividualCase(subject, policy, returnUrl, idempotencyKey)`
- `createOrganizationCase(organization, representatives, policy, returnUrl, idempotencyKey)`
- `getCase(caseReference)`
- `createHostedSession(caseReference, returnUrl)`
- `verifyWebhook(rawBody, headers)`
- `normalizeCaseStatus(providerCase)`
- `healthCheck()`

The adapter must not accept client-supplied provider URLs, policy IDs, tenant IDs, decision statuses or evidence URLs. These are server-controlled configuration or verified provider data.

## Normalized case model

Persist a provider-neutral case record with:

- internal case UUID;
- subject type: `individual` or `organization`;
- TradeMate user ID or organization ID;
- provider name: `metadusk`;
- opaque provider case reference;
- policy/jurisdiction version;
- normalized state;
- reason codes suitable for user display, where provided;
- created, submitted, decided and last-reconciled timestamps;
- webhook event IDs / idempotency keys;
- immutable audit history.

Normalized states:

| State | Meaning |
|---|---|
| `not_started` | No verification case exists |
| `created` | Case created; user has not completed submission |
| `in_progress` | User is completing required checks |
| `submitted` | Evidence submitted; decision pending |
| `needs_action` | More information or a retry is required |
| `under_review` | Manual or enhanced review is underway |
| `verified` | Provider reports the required checks passed |
| `rejected` | Provider decision is negative |
| `expired` | Case/session expired |
| `cancelled` | Case was cancelled |

A provider's `verified` result is evidence for TradeMate's risk policy, not automatic authorization for every TradeMate feature. TradeMate may require additional checks and can suspend/restrict access independently.

## API boundary

TradeMate API endpoints (proposed):

- `POST /api/verification/individual/cases`
- `POST /api/verification/organizations/:organizationId/cases`
- `GET /api/verification/cases/current`
- `GET /api/verification/cases/:caseId`
- `POST /api/verification/webhooks/metadusk`

The browser must never call Metadusk using a private API credential. Case creation, status reconciliation and webhook processing are server-to-server operations.

Metadusk API contract required before implementation:

- versioned HTTPS API base URL;
- server authentication method and credential rotation;
- individual and organization case schemas;
- policy and country/jurisdiction identifiers;
- hosted-session creation and expiry semantics;
- canonical case retrieval and status/reason-code schema;
- webhook event envelope, signature algorithm, key rotation and timestamp semantics;
- idempotency behavior and retry rules;
- evidence-reference and export model;
- deletion, retention, data residency and subprocessor documentation;
- sandbox tenant and synthetic test identities.

Do not invent endpoint paths, payloads, headers or webhook signing rules until Metadusk publishes/approves this contract.

## Webhook security and reliability

- Capture the raw request body before JSON parsing.
- Verify signatures over the exact raw bytes using a dedicated webhook secret/public key and constant-time comparison where applicable.
- Enforce timestamp tolerance and replay protection.
- Persist event IDs with a unique constraint; duplicate delivery must be safe and idempotent.
- Do not trust webhook status alone: retrieve the canonical case from Metadusk before applying a decision.
- Reject unknown case references, tenant/customer mismatches and invalid state transitions.
- Record accepted and rejected webhook attempts without logging document data, biometric payloads, tokens or secrets.
- Provide scheduled reconciliation for missed webhook delivery; do not make a user's verified state depend solely on a single webhook.
- Keep webhook processing asynchronous and bounded; acknowledge only after durable event acceptance.

## Consent, privacy and retention

- Replace the Persona-specific consent agreement with a versioned TradeMate–Metadusk verification notice and privacy disclosure after legal/privacy review.
- Explain the purpose, categories of personal/biometric data, controller/processor roles, recipients, international transfers, retention/deletion, user rights and support/appeal process.
- Record explicit consent/acknowledgment only where required by the approved lawful basis and jurisdiction.
- Do not silently reuse the existing Persona agreement or signature as consent to Metadusk processing.
- Do not store raw documents, selfie images, face templates, liveness recordings or full provider payloads in TradeMate logs or ordinary application tables.
- Define case deletion, account deletion, legal hold and evidence retention jointly with the privacy owner and Metadusk.

## Persona retirement plan

Persona-specific code and schema exist in the current TradeMate source, including the frontend inquiry/status/consent calls, API configuration and webhook handling, migrations 053–055, 058, 060 and 062, plus a Persona-specific staging configuration workflow. This is more than a UI label and must be replaced as one controlled change.

1. Inventory all Persona API routes, service methods, environment variables, secret setup, webhook parser, tests, migration dependencies, document-vault references, dashboards and operational runbooks.
2. Implement and test the Metadusk adapter and normalized verification case model in parallel with the existing flow, behind a server-side provider switch that defaults to disabled until configured.
3. Add forward-only database migrations for normalized verification cases, webhook event deduplication and audit history. Preserve historical Persona migration files and records; do not rewrite applied migration history.
4. Add contract tests with synthetic Metadusk sandbox fixtures for individual KYC, organization KYB, retries, rejection, needs-action, webhook replay, out-of-order events, provider outage and reconciliation.
5. Switch staging to Metadusk only after the Metadusk sandbox contract and secrets are available. Confirm end-to-end KYC and KYB acceptance, then remove Persona routes, UI hooks, environment variables, secrets workflows and provider-specific runtime dependencies.
6. Keep historical Persona evidence/audit records under the approved retention policy; do not bulk-delete historical verification records as part of provider replacement.
7. Remove Persona-specific code and unused schema only after dependency checks. Any data migration must preserve auditability and must not copy Persona raw evidence into Metadusk without a lawful, approved migration basis.

## Release gates

- Metadusk sandbox and API contract available.
- Security and privacy review approved.
- Country-by-country KYC/KYB policy and coverage validated, including Nigerian identity-document paths.
- TradeMate staging adapter, webhook and reconciliation tests pass.
- Individual KYC and organization KYB browser acceptance pass using synthetic/test identities.
- No false `Verified` badge or Alpha permissions from local state, stale provider events or unverified webhook payloads.
- Secrets are stored server-side and never exposed to browser bundles, logs or source control.
- Zero-cost infrastructure constraint is respected; no new paid resources or services are provisioned without explicit cost proof and approval.
- Staging acceptance and explicit release approval precede any production cutover.

## Current implementation boundary

This document records the target integration only. It does not claim that Metadusk Verification API endpoints, sandbox, webhook credentials, case engine or KYC/KYB checks already exist. The existing TradeMate Persona integration remains the current source behavior until the replacement is implemented, tested and explicitly switched over.
