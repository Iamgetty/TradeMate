# Smile ID provider evaluation — Metadusk Identity

**Evaluation date:** 30 November 2026  
**Status:** Desktop technical and commercial diligence only  
**Provider status:** Candidate selected for evaluation; not selected, contracted, activated or approved  
**Rollout scope:** Nigeria and international markets  
**Data rule:** No real identity evidence, biometrics, national identifiers or production credentials may be transmitted during this evaluation.

## 1. Executive assessment

Smile ID is a credible first provider to evaluate for Nigerian individual KYC. Its published material describes Nigerian identity-number and document verification, biometric onboarding, face comparison and liveness-related checks. It also advertises broad international document coverage.

This is not yet a recommendation to adopt Smile ID as the sole global provider. Coverage must be proven per country, document type, product, integration mode and customer eligibility. The headline of 8,500 ID types across 220 countries/territories is not evidence that every product or source-authority check is available in every jurisdiction.

Two material qualification risks are already visible:

1. **Data-handling conflict:** Smile ID's public privacy policy says it acts as a controller for personal data processed through its services, describes biometric facial geometry, government ID numbers and selfies, describes fraud-prevention database processing, and says service information is transferred to and processed in the United States. It also allows retention for fraud-prevention and other lawful purposes. Metadusk's provider contract requires transient evidence handling and no unapproved retention, logging or onward use. This is a P0 contractual and legal gate.
2. **NIN/BVN sandbox gate:** Smile ID says NIN and BVN types are unavailable even in sandbox until company KYC is complete and the wallet is funded. Therefore the core Nigerian registry paths cannot be proven in a free, unauthenticated sandbox.

**Current decision:** Continue desktop diligence and prepare a provider-neutral adapter mapping. Do not create a Smile ID account, request credentials, activate a product, fund a wallet, contact the vendor or transmit evidence until the owner participates and explicitly approves that step.

## 2. Fit against Metadusk's current contracts

Metadusk Identity is headless and server-to-server. The integrator owns capture and consent UX; its backend calls Metadusk; Metadusk normalizes provider outcomes and returns only minimum operational metadata. No provider-specific fields, raw payloads, national identifiers, confidence scores or provider references may leak into public results.

| Metadusk check / capability | Smile ID product evidence | Initial fit | Qualification still required |
|---|---|---|---|
| Government ID / identity | Document verification and identity-number products; Nigeria NIN/BVN and multiple document types advertised | Promising for Nigeria | Exact NG document and ID-number matrix, source authority, fields returned, match semantics, customer eligibility and lawful access |
| Document authenticity | Document verification is available | Unproven as a distinct engine | Written description of tamper/forgery checks, security features, altered-image detection, photocopy/screen/replay handling, per-document coverage, independent evaluations and thresholds |
| Face match | Biometric onboarding and SmartSelfie authentication/compare documented | Plausible | Distinguish selfie-to-ID/authority comparison from selfie-to-enrolled-selfie authentication; obtain thresholds, FMR/FNMR, demographic performance, image constraints and independent test evidence |
| Liveness / PAD | Biometric onboarding, selfie checks and liveness checks documented | Plausible, not qualified | Separate passive selfie checks from active/challenge liveness; obtain attack-resistance evidence for print, screen replay, video replay, masks, injection and deepfakes; independent PAD evaluation and operating point |
| OCR / extraction | Identity/document products return identity fields | Potentially available | Confirm OCR fields, supported scripts/languages, MRZ/barcode handling, confidence and correction behavior; do not assume this replaces Metadusk's isolated OCR stage |
| KYB | Smile ID advertises business verification | Not part of first individual-KYC proof | Separate products, company-registry sources, beneficial-owner data and legal scope must be qualified independently |

A bundled product may return signals relevant to multiple Metadusk stages, but Metadusk must not count one aggregate pass as independent proof that every required stage passed. The adapter must map explicit stage-specific signals; missing, ambiguous, provisional or conflicting signals remain non-verified/manual-review/inconclusive under approved policy.

## 3. Geographic qualification

Smile ID's developer landing page advertises 8,500 ID types across 220 countries/territories. Its product/pricing material also advertises coverage in 52 African countries. These are discovery indicators, not a launch matrix.

Before approving any route, obtain a provider-confirmed matrix with one row per country and issuing authority, document/identifier type, product endpoint and integration mode, supported verification actions, returned fields and match semantics, customer eligibility, sandbox availability, known limitations, current price, SLA and support coverage.

Nigeria must be tested separately for NIN, BVN, passport, driver's licence, voter card and each supported national ID document. Do not infer support for all these from a general Nigeria page. For international launch, select exact target countries and expected volumes before negotiating a commercial package. Current evidence does not justify calling Smile ID a universal global KYC provider.

## 4. Integration and security assessment

### Documented integration shape

The current Smile ID documentation describes an asynchronous job model: Metadusk submits a product request with a callback URL; Smile ID acknowledges with a job identifier; Smile ID processes the job and delivers the result to the callback URL.

Legacy SmartSelfie REST documentation describes signed server-to-server requests, unique partner job IDs, image-package upload and subsequent result callbacks/job-status checks. Treat those details as product/version-specific until Smile ID confirms the current recommended API and webhook contract for each selected product.

### Required adapter design

- Keep all Smile ID secrets in server-side secret custody; never expose them to customer browsers/mobile applications or the Metadusk SDK.
- Generate opaque provider job IDs that disclose no customer ID, NIN/BVN or other personal data.
- Use an asynchronous adapter state machine internally, but do not add a durable identity-evidence queue or verification-history store to Metadusk.
- Confirm how Metadusk can correlate asynchronous callbacks without retaining sensitive evidence or provider payloads. Only minimal, non-identifying operational correlation may be retained if separately approved.
- Authenticate callbacks cryptographically. Legacy SmartSelfie documentation says callback POSTs have no authorization headers and shows a response signature; obtain the current signature-verification algorithm, canonicalization rules, timestamp/replay controls, retry semantics and network controls in writing. Do not trust an unsigned callback or one merely because it contains a Smile job ID.
- Verify callback signatures before parsing/acting on payloads; reject replayed, stale, malformed or mismatched events. Make callback processing idempotent.
- Do not enable automatic retries until job idempotency, duplicate billing and duplicate processing behavior are understood.
- Apply Metadusk's hard deadlines, cancellation behavior, bounded concurrency and evidence-size limits. Confirm Smile ID's maximum image sizes, accepted formats, timeouts and rate limits.
- Disable request/response body logging and SDK telemetry payload capture. Test console, tracing and error-reporting canaries with synthetic fixtures.
- Run strict provider-specific file validation before transmission. Metadusk's generic prefix checks are not full parsing, malware scanning or polyglot detection.
- Normalize only explicit, stage-specific results into Metadusk's fixed outcome and reason-code vocabulary. Never forward raw provider messages, confidence values, identity attributes, source IDs or raw responses.

### Technical questions requiring written answers

1. Which current API version and product endpoints should be used for Nigeria NIN, BVN, document verification, face match and liveness?
2. Which checks run independently and which are bundled? What exact response fields indicate each machine result and human-review result?
3. What do provisional/pending/under-review results mean, and what is the finalization SLA?
4. How are callbacks authenticated? Provide the current webhook signing specification, key rotation, replay protection, retry schedule and job-status API.
5. What are the idempotency guarantees? Can a retry create a second billable job or duplicate biometric enrollment?
6. What are per-product limits for image dimensions, file size, formats, rate, concurrency and job duration?
7. Does any product retain an enrolled selfie/reference image for future authentication? Can this be disabled for a one-time check?
8. What exact data is stored in fraud-prevention/duplicate-detection systems, for how long, and can a customer opt out?
9. Can Smile ID operate in strict transient-processing mode with no retained documents, selfie images, biometric templates, raw payloads, identity attributes, backups or provider-side logs beyond a specifically agreed short operational window?
10. Which processing locations, storage regions, backup regions, support locations and subprocessors apply to each product? Can processing be contractually restricted to an approved region?
11. Can Smile ID contractually support Metadusk as a named processor/subprocessor to the customer, with the customer's controller instructions governing purpose and retention?
12. What independent document-authenticity and PAD evaluations are available, including test protocols, attack classes, operating points, error rates and demographic performance?

## 5. Privacy, legal and data-residency gate

The public Smile ID Privacy Policy (last updated 2 February 2026) states that Smile ID acts as a controller for personal data processed through its services. It identifies facial geometry, government ID numbers and selfies as personal-information categories. It describes hashed data processing for fraud prevention, sharing with selected partners and service providers, and transfer/processing in the United States and potentially other countries. It permits retention where necessary for fraud prevention, legal obligations and other lawful purposes.

These published terms appear materially broader than Metadusk's current provider-adapter contract. They do not prove that Smile ID retains every submitted document or that a compliant service-specific arrangement is impossible. They mean we must not assume zero retention, processor-only status, Nigeria-only processing or deletion on request.

**P0 required documents and decisions:**

- Current MSA/order form and product-specific DPA, with controller/processor/subprocessor roles expressly defined.
- Complete data-flow and subprocessor list, including primary processing, storage, backups, fraud databases, human-review locations, support access and telemetry.
- Country-by-country transfer mechanism and applicable NDPA/GDPR/other local-law assessment.
- Exact retention schedule by product and data category: documents, images, biometric templates/embeddings, extracted attributes, fraud hashes, job metadata, callbacks, logs, backups and legal holds.
- Deletion/erasure SLA, evidence of deletion, and exceptions for fraud prevention or legal retention.
- Written confirmation whether biometric reference enrollment, cross-customer matching, fraud-database reuse, model training or product improvement can be disabled or constrained.
- Security certifications/reports, penetration-test summary, encryption/key-management details, access controls, incident notification SLA, breach cooperation, audit rights and business-continuity commitments.
- Written confirmation that the proposed Nigerian use case and each international market are permitted for the named customer and Metadusk's precise technical role.

**Stop condition:** If Smile ID cannot contractually meet the approved data-minimization, transfer, retention and processor-role requirements, do not integrate it into the affected Metadusk route. Consider a separate provider for that country/check rather than implicitly weakening the platform's privacy contract.

## 6. Commercial assessment

The following terms are published in Smile ID's Help Center. The exact per-check price list is linked from the official help article but was not retrievable in this research pass; no per-check price is invented here.

| Item | Published information | Commercial implication |
|---|---|---|
| Pay-As-You-Go | Intended for fewer than 5,000 verifications/month; fixed list price per product and ID type; prepaid USD wallet; no fixed contract term | Flexible at low volume, but prepaid exposure and USD FX/card costs |
| Enterprise | Intended for 5,000+ verifications/month; minimum annual spend USD 40,000, billed monthly; volume discounts; negotiated annual contract | Significant minimum commitment; request quote only after credible volume forecast |
| Enterprise billing | Local currency where Smile ID has a local entity, including NGN in Nigeria | Potentially preferable for Nigerian contracting and FX management |
| PAYG activation | One-time USD 50 activation fee; no subscription or minimum monthly spend | Confirm exact invoice/tax treatment and when fee is charged |
| Initial PAYG funding | First wallet top-up at least USD 100; USD 50 activation fee is deducted and the remaining USD 50 stays as wallet balance | Do not fund until terms and expected consumption are approved |
| Production attempts | Charged per attempt, including failed checks and retries; authority/database outages are stated as non-billable | Retry and poor-image resubmission policy materially affects unit economics |
| Sandbox | Sandbox jobs are free after portal access is created | Not fully free to qualify NIN/BVN: those types require completed company KYC and funded wallet even in sandbox |
| Refunds | Wallet deposits are non-refundable | Avoid speculative wallet funding |
| VAT | Published list prices exclude VAT | Add applicable taxes to unit economics |
| Support | PAYG email/ticket support; dedicated account manager and enhanced support for Enterprise | Confirm response times and escalation coverage before production |

### Commercial quote required

Request a written quote with line items for each target country and product, not one blended KYC rate: NIN, BVN, each Nigerian ID document and registry lookup; document verification/authenticity; biometric KYC; face match/SmartSelfie; liveness/PAD; retries, failed attempts, manual review and inconclusive results; callback/status checks; minimum commitment, volume tiers, overages and price increases; wallet expiry, refunds, FX, payment fees and taxes; implementation/support fees, SLA credits and termination/deletion fees.

Ask for 1k, 5k, 10k, 25k and 50k monthly volume scenarios split by Nigeria and international countries. Confirm whether the USD 40k Enterprise minimum is calculated across products and markets together and whether a negotiated pilot can avoid an annual minimum. Public guidance says PAYG custom quotes/pilot pricing are not offered and Enterprise discounts begin at the 5,000/month threshold; confirm directly before forecasting.

### Unit-economics model

Monthly provider cost = (successful attempts + failed attempts + billable retries) × per-attempt price + fixed/contract fees + taxes + FX/payment costs.

Calculate effective cost per completed verification, not merely cost per API call. Include manual-review rates, retries caused by poor image quality, user abandonment and authority outage exclusions.

## 7. Proposed evaluation stages

| Stage | Work | Permitted data/actions | Exit condition |
|---|---|---|---|
| 0 — Desktop diligence (current) | Obtain current docs, product/country matrix, contract/DPA, security pack, retention and commercial quote | Public information and synthetic architecture examples only; no vendor account or contact | P0 unknowns answered or explicitly unresolved |
| 1 — Owner-approved onboarding | If jointly approved, complete company onboarding and obtain sandbox terms/credentials | Company documents and vendor account information only with owner participation; no end-user identity evidence | Terms accepted, DPA reviewed, data flow approved and credential custody agreed |
| 2 — Authorized sandbox proof | Implement adapter against approved sandbox using provider test identities only | Synthetic/test identities only; no real NIN/BVN, passports, selfies or production users | Passing technical/security/coverage tests and independently reviewed stage mappings |
| 3 — Country-specific pilot decision | Assess one named customer and one country/product route | Live evidence only after separate explicit approval and lawful customer/provider access | Written legal, security, biometric, commercial, operational and owner sign-off |
| 4 — Controlled production | Enable only the approved country/product route with kill switch and monitoring | Minimum approved data and purpose only | SLA, incident, audit, deletion and periodic requalification controls operating |

## 8. Authorized-sandbox test plan

Use only vendor-provided test identities and synthetic fixtures. Never put real identity data in CI.

- Country/document/product positive and negative cases for each launch market.
- Name/date-of-birth/ID-number mismatch, expired/invalid/unsupported document, unreadable image and malformed file.
- Document manipulation: altered text/photo, replacement photo, tampered MRZ/barcode, photocopy, screen replay and synthetic document.
- Face matching: same person, different person, poor image, occlusion, demographic performance and threshold boundary cases.
- PAD: print, screen replay, video replay, mask, camera injection, virtual camera, deepfake and other vendor-relevant attacks.
- Human-review, pending, inconclusive, timeout, provider outage and callback delay paths.
- Callback signature invalidity, stale timestamp, replay, duplicate delivery, out-of-order delivery and payload mutation.
- Idempotency, timeout/cancellation, rate limits, concurrency and retry billing behavior.
- No-evidence-retention and no-log tests, including SDK telemetry, callbacks, support traces and provider portal/job history.
- Exact mapping into Metadusk's fixed outcomes/reason codes; no provider confidence scores or raw identifiers exposed.

## 9. Go/no-go recommendation

**Proceed with Smile ID as the first vendor under evaluation, not as an approved provider.**

- **Nigeria:** high-priority proof-of-fit candidate, subject to written product/source coverage, NINAuth/customer eligibility where applicable, and the data-handling gate.
- **International:** evaluate country by country. Do not assume a single global route from the 220-country marketing claim. Keep alternative-provider capability in the architecture.
- **Document authenticity:** unproven until Smile ID supplies stage-specific technical evidence and evaluation results.
- **Face match and liveness:** promising product fit, but no Metadusk engine qualification until independent performance/attack evidence and thresholds are reviewed.
- **Privacy:** current public policy raises a material mismatch with Metadusk's strict transient/no-retention model. Resolve contractually before any evidence transmission.
- **Commercial:** PAYG can suit low volume, but the USD 40k Enterprise annual minimum and billable failed attempts/retries need volume-based modeling. Exact check prices remain outstanding.

No provider adapter, account, credentials, sandbox, product activation, contract, route approval or deployment is created by this evaluation.

## 10. Official source register

Smile ID-owned public sources reviewed on 30 November 2026. Product/version applicability must be reconfirmed before implementation.

1. [Developer documentation overview](https://docs.usesmileid.com/) — asynchronous job flow and product categories.
2. [Onboarding with Biometrics](https://docs.usesmileid.com/products/onboarding-with-biometrics) — identity plus selfie/liveness model and callback flow.
3. [SmartSelfie Authentication](https://docs.usesmileid.com/products/biometric-authentication) — registered selfie prerequisite, comparison and documented REST integration.
4. [ID coverage](https://docs.usesmileid.com/id-coverage) — country and ID-type matrix; obtain provider-confirmed export for target routes.
5. [Privacy Policy](https://usesmileid.com/assets/docs/04-Privacy-Policy.pdf) — last updated 2 February 2026; controller role, data categories, fraud-prevention processing, retention and international transfers.
6. [Plans](https://help.usesmileid.com/hc/en-us/articles/52823316808721-What-plans-do-you-offer) — PAYG and Enterprise thresholds/commitments.
7. [Setup, fees and contracts](https://help.usesmileid.com/hc/en-us/articles/52823745062929-Setup-Fees-and-Contracts) — list pricing link, activation fee, volume discounts and contract terms.
8. [Billing, wallet and refunds](https://help.usesmileid.com/hc/en-us/articles/52824084791185-Billing-wallet-and-refunds) — top-up, per-attempt billing and refund policy.
9. [Sandbox access and testing](https://help.usesmileid.com/hc/en-us/articles/52752790849681-Sandbox-Access-and-Testing) — free sandbox and NIN/BVN KYC/funding restriction.
10. [Requirements and eligibility](https://help.usesmileid.com/hc/en-us/articles/52753591531281-Requirements-Eligibility) — foreign-incorporated customer eligibility for African verification.
11. [Getting started](https://help.usesmileid.com/hc/en-us/articles/52751430527377-How-do-I-get-started-with-Smile-ID) — onboarding sequence.
12. [Documents and KYC review time](https://help.usesmileid.com/hc/en-us/articles/52828485505681-Documents-and-KYC-review-time) — published company KYC requirements and review estimate.

## 11. Owner inputs needed before commercial recommendation

No immediate action is required to complete this desktop evaluation. Before any account/onboarding step, the owner should confirm:

- Exact initial international countries (not just global).
- Expected monthly verification volume per country and product.
- Whether the contracting legal entity is a Nigerian limited company or another entity type (some Smile ID products are restricted by entity type).
- Whether any provider-side retention or US transfer is acceptable, or whether strict zero-retention/approved-region processing is non-negotiable.
- Whether Smile ID may be contacted for written answers and a quote, and who will participate.
