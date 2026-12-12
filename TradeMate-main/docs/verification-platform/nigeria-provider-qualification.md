# Metadusk Identity — Nigeria provider qualification (KYC first)

**Research snapshot:** 29 November 2026  
**Status:** Desktop qualification only. No provider selected, no outreach sent, no credentials obtained, no live identity data processed.  
**Scope:** Individual KYC first; KYB and biometric capabilities are assessed separately.  
**Product constraint:** Metadusk Identity processes evidence transiently in memory and returns a normalized result. It does not retain identity evidence, biometrics, national identifiers, raw provider responses, verification histories or operational payloads.

## 1. Decision summary

**Do not build a provider-specific production adapter yet.** Nigeria has a defined NINAuth institutional access model, but Metadusk Identity's eligibility to participate in that chain has not been proven. The official NINAuth pages describe two different positions:

- An enterprise customer connects through an approved identity Verification Partner and must have a physical presence in Nigeria, comply with the Nigeria Data Protection Act, obtain informed consent, use the service only for approved purposes, implement access controls and monitoring, provide compliance reporting and accept independent audits.
- An identity Verification Partner chooses an Aggregator, enters into a formal agreement, and is subject to NINAuth approval. The public page describes a Nigerian-presence requirement and an approval/connection process.

Metadusk Identity must not assume that a generic KYC vendor's NIN API automatically satisfies the NINAuth route. Before any NIN adapter is activated, obtain written confirmation that the selected vendor is currently listed/approved for the required role, that the proposed customer is eligible, and that Metadusk Identity may be named as a technical processor/subprocessor. The public approved-partners directory is searchable but its entries were not machine-readable in this research pass; no provider's NINAuth approval status is asserted here.

**Initial technical shortlist (not a selection):**
1. **Dojah** — first API proof-of-fit candidate, because its published help material says identity-lookup results are not permanently stored and are retained only as operationally required. That statement is not a contractual zero-retention guarantee; confirm exact API product, logs, backups, fraud hashes, subprocessors and deletion behavior in an executed DPA.
2. **Smile ID** — strong KYC and biometric capability candidate, with published Nigeria coverage for NIN/BVN/phone and multiple document types, server-to-server libraries and API. Its published privacy policy says service data is transferred to and processed in the United States and permits certain fraud-prevention retention. This conflicts with Metadusk Identity's strict no-retention/no-unapproved-transfer position unless an agreed service-specific DPA, data-flow and retention schedule resolves it.
3. **Prembly** — broad Nigerian registry, document and biometric coverage with documented REST endpoints. Public product documentation also describes Customer 360, cases, webhooks, audit exports and responses that can include registry photos/base64 data. A narrow API-only, no-retention mode and NINAuth role must be proven contractually; default product workflows must not be used.
4. **VerifyMe** — Nigeria-focused API candidate. Its published onboarding guide requires a corporate account, manager enablement, API keys and account funding. The material reviewed does not establish NINAuth status, current channel coverage, retention/deletion guarantees, subprocessor chain or technical controls. Keep as a secondary diligence lead.

No ranking above constitutes an endorsement, compliance certification, contract, or evidence of current source-authority entitlement.

## 2. NINAuth is the first institutional gate

### Enterprise route

NINAuth's official enterprise page states that a private organization operating in Nigeria accesses NIMC verification services through an approved identity Verification Partner. Its published criteria include:

- physical presence in Nigeria and subjection to Nigerian law;
- compliance with the Nigeria Data Protection Act;
- use of an approved identity Verification Partner;
- informed consent for NINAuth matching;
- use only for the purpose(s) for which access was granted;
- robust information security and access controls, usage logging/monitoring, compliance reporting and independent audit.

The enterprise page says the chosen Verification Partner notifies NINAuth after entering into an agreement with the enterprise; NINAuth then reviews the application and the partner facilitates connection setup. It publishes an indicative 5–7 business-day review of partnership terms, not a guaranteed end-to-end onboarding SLA.

### Verification Partner / Aggregator route

NINAuth's partner page describes Verification Partners as private organizations that provide identity verification services to clients and connect through a designated Aggregator. It says applicants should choose an Aggregator, enter into a formal agreement, and have the Aggregator notify NINAuth. NINAuth then reviews the application and the Aggregator facilitates connection setup. The page also describes physical presence in Nigeria, NDPA compliance, consent, approved purpose, security controls, compliance reporting and independent audits.

The exact role terminology and requirements should be confirmed directly with NIMC/NINAuth; the public pages use both “Verification Partner” and “Aggregator” and should not be interpreted as a complete legal opinion.

### Required written answers before NIN work

1. Is NINAuth the required route for the proposed private-sector NIN authentication use case, and which current policy/directive governs that requirement?
2. Which companies are currently approved as Aggregators and which are approved Verification Partners? Provide the current official list and the exact entity names/registration numbers.
3. Is each shortlisted vendor (Dojah, Smile ID, Prembly, VerifyMe) currently approved for the relevant NINAuth role and NIN verification method? Provide written proof and scope.
4. Can a customer enterprise contract with an approved Verification Partner while naming Metadusk Identity as a technical processor/subprocessor? Is prior NIMC approval required for that subcontractor?
5. Does Metadusk Identity itself need a Nigerian incorporated entity/physical presence or a direct NINAuth agreement if it is only the customer's named processor?
6. Which purposes, customer sectors, NIN fields, match types and biometric modalities are permitted? Is raw NIN submission permitted, or must the NINAuth wallet/consent/share-code/QR flow be used?
7. What is the required consent evidence, notice text, purpose binding, subject experience and withdrawal mechanism?
8. What are the permitted output fields? Can the provider return only a minimal match assertion, status and approved reason code without registry photo or full demographic payload?
9. What audit, usage-monitoring, reporting, rate-limit, incident, retention and deletion requirements apply to the customer, provider, Aggregator and named processor?
10. What sandbox, test identities, API specification, authentication, network allowlists, certification and production activation steps apply?

**Stop condition:** no NIN lookup endpoint is called and no NIN provider is treated as approved until the access chain, legal purpose, named processor, technical method and written permissions are established.

## 3. Provider comparison

| Candidate | Publicly documented Nigeria capabilities | Integration evidence | Retention / data-flow signals | Qualification outcome |
|---|---|---|---|---|
| **Dojah** | Nigeria KYC APIs documented for identity lookups; official docs include Nigerian driver's-licence lookup. | REST API docs; API App ID and private/secret key. | Dojah help article says identity-lookup results are not permanently stored and are retained only as operationally required. Other Dojah products/terms describe six-month verification-data retention; do not generalize the help article across products. | **P1 API proof-of-fit.** Obtain product-specific DPA and precise transient-processing/logging/backups confirmation. NINAuth role unverified. |
| **Smile ID** | Vendor advertises NIN, BVN, phone, multiple Nigerian ID documents, document verification, face matching/liveness and AML. | Public REST API, server-to-server libraries and SDKs. | Public privacy policy says service data is transferred to/processed in the US and permits retention for fraud prevention and other lawful purposes. | **P2 capability candidate.** Strong breadth; likely policy conflict until service-specific transfer and retention terms are approved. NINAuth role unverified. |
| **Prembly** | API directory documents Nigerian NIN, BVN, driver's licence, passport, voter card, phone, face and other channels; KYC page also documents biometrics/liveness. | REST POST endpoints with X-API-Key; exact per-channel schemas in reference docs. | Docs describe registry-photo/base64 response for NIN-with-face and wider product functions including Customer 360, cases, webhooks and audit exports. | **P2 API candidate.** Must prove API-only no-retention mode and exclude dashboards, vaults, exports, workflow history and raw response retention. NINAuth role unverified. |
| **VerifyMe** | Nigeria identity-verification API is documented; precise current NINAuth/NIN source coverage not established in this review. | Corporate account, API enablement by account manager, API keys/webhooks, prepaid billing. | No sufficiently specific public API retention, data location, backup or processor terms were established in this review. | **P3 diligence lead.** Obtain current channel catalogue, DPA, security pack and NINAuth proof before technical evaluation. |

### Provider-specific diligence

#### Dojah

Public evidence:
- Identity-lookup help article: https://support.dojah.io/articles/does-dojah-store-data-from-identity-lookups
- Nigeria API documentation: https://docs.dojah.io/
- Privacy policy: https://dojah.io/privacy-policy
- Terms: https://dojah.io/terms

Questions:
- Does the no-permanent-storage statement apply to the exact NIN, BVN, driver's licence, passport and CAC APIs proposed for Metadusk Identity?
- What operationally required retention applies to request bodies, response bodies, application logs, security logs, telemetry, backups, disaster-recovery media, support tickets, fraud signals and derived hashes?
- Does Dojah persist identity hashes, device fingerprints or biometric templates for fraud prevention, and can these be disabled for this use case?
- What is the exact hosting/processing region and full subprocessor list, including remote support access?
- Can Dojah return only the normalized fields/assertion requested, with no raw registry payload or photo?
- Can the DPA expressly prohibit onward retention and require deletion confirmation for any transient buffers/logs/backups within defined time windows?
- Is Dojah currently an approved NINAuth Aggregator/Verification Partner for the required use case, and can Metadusk Identity be named as subprocessor?

#### Smile ID

Public evidence:
- Nigeria coverage: https://smile.id/countries/nigeria
- Developer docs: https://docs.usesmileid.com/
- Privacy policy: https://www.smile.id/assets/docs/04-Privacy-Policy.pdf
- DPA and retention-policy pages: https://smile.id/data-processing-agreement and https://smile.id/data-retention-policy

Questions:
- Can the Nigeria flow use server-to-server API only, without requiring Smile-hosted customer journey or client SDK?
- Can the customer/Metadusk Identity flow be configured for no retention of documents, selfies, biometric templates, registry photos and raw provider results, including fraud-prevention copies?
- Can data remain in Nigeria or another specifically approved jurisdiction? What exact regions, subprocessors, backups and support-access locations apply?
- Can the vendor provide a signed DPA schedule that overrides generic retention defaults for this service?
- What are the model performance thresholds, liveness attack testing, demographic performance evidence, false-accept/false-reject metrics and human-review options?
- Is Smile ID a current approved NINAuth Aggregator/Verification Partner for the required purpose?

#### Prembly

Public evidence:
- KYC guide: https://docs.prembly.com/guides/products/verification/kyc
- KYC channel directory: https://docs.prembly.com/guides/reference/verification-services?type=kyc
- KYB channel directory: https://docs.prembly.com/guides/reference/verification-services?type=kyb
- Biometrics channels: https://docs.prembly.com/guides/products/biometrics/channels

Questions:
- Can the exact API channels be purchased and invoked without dashboard, Customer 360, case-management, export, webhook-history or workflow-retention features?
- Does the NIN-with-face endpoint return registry photo and raw demographic fields by default? Can those fields be suppressed at source?
- Are request/response payloads stored in application logs, usage dashboards, API call history, analytics, backups or support systems? What retention and deletion settings exist?
- Can a contractually enforced no-retention/no-logging configuration be applied to all evidence and provider responses?
- Can the provider return only a small allowlisted assertion, normalized confidence band and safe reason code?
- Is Prembly a current approved NINAuth Aggregator/Verification Partner for the proposed NIN route?

#### VerifyMe

Public evidence:
- API onboarding: https://docs.verifyme.ng/introduction/getting-started

Questions:
- Which Nigerian identity sources and biometric/document channels are currently active and supported through the API?
- What entity operates each source connection and what authority permits the access?
- Does API enablement require a Nigerian customer account, and can Metadusk Identity be a named technical processor?
- What are retention, hosting, subprocessor, backup, logging, deletion and breach-notification terms?
- Is VerifyMe currently an approved NINAuth Aggregator/Verification Partner for the proposed route?
- What sandbox, rate limits, pricing, SLA and support escalation are available?

## 4. Nigeria-specific legal and identity-source gates

### NIN / NIMC

- NIMC's official site advertises NINAuth as the NIN authentication service.
- NINAuth's enterprise/partner pages set out a controlled access chain; do not assume raw NIN lookups are generally open to any API customer.
- NIMC's Central Billing System describes an Authentication Service Agent (ASA) licensing/integration path, with integration licensing and provisioning steps. Confirm whether this applies to Metadusk's exact business model or whether NINAuth partner access is the only viable path.
- NIMC's published fees page says NIN Verification Service API access is currently free for approved registered developers; this does not override approval, licensing, purpose, contract or NINAuth requirements.

### Data protection

Nigeria Data Protection Act 2023 and the NDPC GAID 2025 govern the controller/processor arrangement and cross-border transfers. Before any live processing:
- identify customer/controller, Metadusk Identity/processor or subprocessor, source provider and all subprocessors;
- document lawful basis, purpose limitation, data minimization, notices/consent where applicable and sensitive-data safeguards;
- complete DPIA/transfer assessment where required;
- determine whether NDPC registration as a controller/processor of major importance applies to each relevant entity;
- obtain written transfer mechanism/adequacy or other applicable lawful basis for every international data flow;
- contractually define security, confidentiality, subprocessor approval, incident reporting, data-subject requests, deletion and audit rights.

Do not rely on older vendor website references to the former NDPR as a substitute for current NDPA/NDPC analysis.

### KYB / CAC

Prembly's API directory documents CAC Basic/Advanced verification endpoints, but a published endpoint is not proof of commercial redistribution rights or entitlement for Metadusk Identity. Confirm the CAC source, permitted use, fields, freshness, official evidence, fees, onward disclosure and customer/processor roles. Treat KYB as a separate launch gate from individual NIN KYC.

### BVN

BVN is a separate financial identity source and should not be assumed to be interchangeable with NIN. Obtain the provider's exact NIBSS/financial-sector source entitlement, customer-sector eligibility, purpose, consent, permitted match attributes and onward-processing rights before adding BVN. Do not infer BVN access from NINAuth approval.

## 5. Stateless integration requirements for every provider

A provider is technically acceptable only if the signed contract and verified configuration support all of the following:

1. Request evidence is sent server-to-server from Metadusk Identity to the provider over TLS using the provider's approved API.
2. Provider credentials remain in server-side secret custody; no key appears in SDK/browser/mobile code, response, log or source control.
3. The provider does not retain raw request evidence, identity documents, biometric samples/templates, government identifiers or raw responses beyond transient execution, except a specifically disclosed and legally mandated minimum that the product owner has explicitly approved. The current product policy does not allow silently accepted retention.
4. No evidence/raw response is copied into API request logs, dashboards, support systems, telemetry, analytics, traces, caches, queues, exports, webhooks, backups or disaster-recovery media.
5. The provider returns a response that can be reduced to a minimal normalized outcome and safe reason codes; registry photos, complete demographic records, raw documents and raw provider payloads are discarded.
6. Exact processing regions, subprocessors, remote support locations, backups and cross-border transfers are documented and approved.
7. Provider confirms deletion/expiry behavior and provides audit evidence; contract must cover derived biometric templates, hashes and fraud signals, not only original uploads.
8. Provider supports synthetic sandbox data and does not require real customer data for integration tests.
9. Provider-specific timeouts, rate limits, abuse controls and error mapping are documented. No automatic fallback to another unapproved provider.
10. No provider's webhook, dashboard history or asynchronous result store is enabled by default.

**Important distinction:** Metadusk Identity's own no-storage design does not make an upstream provider stateless. The complete processing chain must meet the product's privacy commitments.

## 6. Proposed first integration sequence

1. **No-data access confirmation:** verify current NINAuth approved Aggregator/Verification Partner list and determine whether customer-sponsored processor participation is allowed.
2. **Dojah proof-of-fit:** request written answers and a synthetic-data sandbox only if the NINAuth role and processor delegation are confirmed. Test only the smallest KYC endpoint that is authorized.
3. **Parallel comparison:** obtain equivalent retention, data-location, NINAuth and commercial evidence from Smile ID and Prembly. Keep VerifyMe as a secondary lead.
4. **API contract mapping:** map one approved provider response into Metadusk Identity's normalized KYC result without returning registry data, provider references, photos or raw payload.
5. **Security verification:** use synthetic test data; add adapter tests for no raw response leakage, no logging, timeouts, oversized responses, malformed provider results and data-reference disposal.
6. **Legal/contract approval:** execute DPA, subprocessor authorization, provider agreement, lawful-purpose/consent design and transfer approval before production credentials or real identity data.
7. **Country enablement:** only after product-owner sign-off, security review, legal sign-off, operational readiness and documented provider authority, change the Nigeria/product coverage record from non-live to live.

No provider has been selected and no country coverage status is changed by this document.

## 7. Immediate decision register

| Decision | Current answer | Evidence needed to close |
|---|---|---|
| Can Metadusk Identity directly call NINAuth? | **Not established.** | NIMC/NINAuth written role and onboarding answer |
| Can an approved provider call NINAuth for a customer? | **Official model supports approved Verification Partners; specific vendors unverified.** | Current approved-partner list and provider scope confirmation |
| Can a customer sponsor Metadusk Identity as processor? | **Unknown.** | Written NINAuth + provider + counsel approval |
| Best first technical proof-of-fit? | **Dojah, conditional only.** | Service-specific no-retention DPA, source entitlement, sandbox and NINAuth approval |
| Best breadth candidate? | **Smile ID.** | US transfer and retention compatibility; NINAuth eligibility |
| Best documented multi-channel API alternative? | **Prembly.** | API-only no-retention mode, response minimization and NINAuth eligibility |
| Is Nigeria KYC live? | **No.** | All legal, provider, security, operational and commercial gates above |

## 8. Primary source references

- NINAuth — [Enterprise access](https://ninauth.nimc.gov.ng/enterprises)
- NINAuth — [Verification Partner / Aggregator route](https://ninauth.nimc.gov.ng/verification-partner)
- NINAuth — [Approved partners directory](https://ninauth.nimc.gov.ng/approved-partners)
- NINAuth — [NINAuth consent and verification methods](https://ninauth.nimc.gov.ng/get-started)
- NIMC — [Central Billing System / ASA and integration licensing](https://nimccbs.gov.ng/)
- NIMC — [Verification service fees](https://nimc.gov.ng/fees)
- NDPC — [Nigeria Data Protection Act / GAID 2025](https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf)
- NDPC — [NDPA 2023 official text](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf)
- Dojah — [Identity lookup storage statement](https://support.dojah.io/articles/does-dojah-store-data-from-identity-lookups)
- Dojah — [Privacy policy](https://dojah.io/privacy-policy)
- Smile ID — [Nigeria capabilities](https://smile.id/countries/nigeria)
- Smile ID — [Privacy policy](https://www.smile.id/assets/docs/04-Privacy-Policy.pdf)
- Prembly — [KYC API guide](https://docs.prembly.com/guides/products/verification/kyc)
- Prembly — [Nigeria KYC endpoint directory](https://docs.prembly.com/guides/reference/verification-services?type=kyc)
- VerifyMe — [API onboarding guide](https://docs.verifyme.ng/introduction/getting-started)

This is a technical/commercial research document, not legal advice. Reconfirm source terms and authority requirements with Nigerian counsel and NIMC/NDPC before onboarding or live processing.
