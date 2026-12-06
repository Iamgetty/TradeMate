# TradeMate third-party integration register

**Purpose:** canonical procurement and implementation inventory for every named external software provider, platform, data source and infrastructure service discussed in the TradeMate roadmap. This register is a planning control, not a statement that every provider is selected, contracted, configured, or deployed.

**Status definitions**
- **In use / code present:** source code or current service configuration shows an integration or dependency; production acceptance may still be outstanding.
- **Current platform:** presently used to host, build, deploy or operate TradeMate.
- **Planned direction:** architecture or product direction is recorded, but deployment/procurement is not complete.
- **Evaluate:** candidate only; no vendor selection or contract implied.
- **Alternative:** competing implementation option; do not deploy in parallel by default.
- **Placeholder / not connected:** UI or product intent exists without a working external integration.
- **Not selected:** capability is required or anticipated, but no vendor has been chosen.

## Identity, KYC, KYB and financial-crime controls

TradeMate is a global contract marketplace. Identity and business verification must support African markets and global markets, with country-by-country evidence rather than relying on headline country counts.

| Provider | Capability | Register status | Selection / acceptance gate |
|---|---|---|---|
| Sumsub | Global individual KYC, business KYB, beneficial-owner checks and AML workflows | **Evaluate — preferred first candidate, not selected** | Demonstrate actual person/document and company-registry coverage by country; verify directors/UBOs, non-standard entities, manual fallback, data residency, retention, pricing, SLA and webhook security. |
| Veriff | Individual identity verification and business verification | **Evaluate — challenger** | Benchmark document coverage, liveness/biometric performance, fraud controls, KYB jurisdiction depth and commercial terms against Sumsub. |
| Trulioo | Global identity and business registry/data verification | **Evaluate — KYB challenger** | Validate registry-source depth, ownership data, entity types, African coverage and fallback evidence per country. |
| Moody's | Corporate/entity intelligence, ownership and risk data | **Evaluate — specialist due-diligence option** | Assess whether deeper corporate intelligence is needed beyond primary KYB; verify source freshness, licensing, geography and costs. |
| Smile ID | African identity verification | **Evaluate — regional fallback candidate** | Assess country/document coverage and use only where it materially improves coverage or outcomes; not the global default. |
| Dojah | African identity and compliance APIs | **Evaluate — regional fallback candidate** | Validate exact country and product coverage, registry access, reliability, security and data terms. |
| Onfido / Entrust | Identity verification | **Evaluate — existing roadmap candidate** | Reassess against Sumsub, Veriff and Trulioo using the same global test matrix; do not assume selected. |
| KYC/KYB provider-neutral adapter | TradeMate integration boundary for provider routing, normalized decisions, evidence references and audit history | **Planned — required architecture** | Keep user identity attached to the user and business verification attached to the organization; support multiple providers and manual review. |
| Resend | Registration verification and transactional email | **In use — runtime delivery tested and user-confirmed** | Runtime credentials are configured server-side and the user confirmed a successful delivery test. Retain webhook/delivery monitoring and sender-domain reputation checks. |

**Global KYB acceptance rule:** a provider's advertised country count is not sufficient. Maintain a country-by-country matrix for company registry lookup, legal existence/status, directors, shareholders/beneficial owners, representative authority, address, document-based fallback and manual review. Include African countries and less-digitized registries. Do not block an otherwise supported country solely because an automated registry API is unavailable; use a documented risk-based manual/document workflow where legally permissible.

**Registration product rule:** individual onboarding runs KYC against the user; business onboarding runs KYB against the organization and KYC against the registering representative. Verify directors/beneficial owners where required by jurisdiction, legal form and risk. A business certificate alone is not proof of representative authority or beneficial ownership.

## Marketplace, trading and external data integrations

| Provider / software | Product area | Register status | Acceptance / notes |
|---|---|---|---|
| MetaTrader 5 (MT5) | Forex platform connectivity | **Code present; live collector not connected** | AWS feed reports 0 MT5 quotes. The Windows broker-connected terminal/collector still needs setup and a secure ingestion token; this is not proof of brokerage execution or custody. |
| Exness | Forex / MT5 quote source | **Collector integration foundation; no live quotes** | AWS feed reports 0 MT5 quotes. Verify broker login, symbol mapping, token-protected ingestion and freshness after the user's terminal collector is configured. |
| Binance | Crypto spot market data | **In use — AWS feed is partially live** | Latest AWS readiness: 4/5 upstream providers live and 63/75 books fresh. The deployed web bundle still points its central aggregated book client at the legacy Render feed. No Render health check was performed. Verify AWS WebSocket/freshness acceptance before switching. No implication of user trading/custody. |
| Bybit | Crypto spot/derivatives market data | **In use — AWS spot/linear feeds configured; overall feed degraded** | Latest aggregate AWS readiness is 4/5 providers live and 63/75 books fresh. Market-data integration only; do not infer every instrument is live. |
| Twelve Data | Financial/market data | **Not configured in AWS; legacy UI dependency remains** | AWS FX provider reports OANDA not configured and 0 quotes. The compiled web bundle still opens its legacy Render FX stream. No Render health check was performed. Do not fabricate quotes; FX instruments without a verified live feed must remain unavailable. |
| OpenSea | NFT collection/item data | **Code present; deployed provider disconnected** | Live `/api/nfts`, `/api/nft-collections` and `/api/nft-collection` routes return HTTP 503 with `configured:false` because `OPENSEA_API_KEY` is absent from the deployed web runtime. Configure server-side and retest. |
| OANDA | Forex data/provider | **Not configured / excluded from current Forex foundation** | Current roadmap says no OANDA credentials; do not imply active integration. Reconsider only through explicit provider decision. |

## Cloud, hosting, delivery and developer platform

AWS is the current API/database/feed runtime with Cloudflare at the edge. The branded domains serve Worker `trademate-staging`; candidate Worker `trademate` is not promoted. Render is not used for current operational checks. PR #393 changes the source web bundle to the AWS feed; the currently deployed Worker requires a separately approved asset deployment before the change is live. AWS readiness is 4/5 upstream providers live, 63/75 books fresh, FX not configured and MT5 broadcast disabled. No Render health check or resource change was performed. GCP is optional, not a parallel default stack.

| Provider / service | Purpose | Register status | Notes / alternatives |
|---|---|---|---|
| Render | Legacy web/API/feed hosting and source managed PostgreSQL | **Not used for current checks; legacy runtime reference remains** | PR #393 changes the source web bundle away from the legacy Render feed. The currently deployed Worker may still serve its previous asset until an approved deployment. No Render health check or resource inspection was performed. Historical source-database retention/retirement state is unverified; do not infer current service or database status from old audit dates. |
| GitHub / GitHub Actions | Source control, CI and deployment workflows | **Current platform** | Protect main, exact-head CI, reviewed changes and deployment provenance. |
| AWS | Primary cloud platform | **In use — staging runtime deployed** | API runs on EC2 and uses RDS PostgreSQL; exchange-feed is exposed through Cloudflare Tunnel. Latest feed readiness: 4/5 providers live, 63/75 books fresh, FX not configured and MT5 disabled. |
| Cloudflare | DNS, edge Worker hosting, tunnel ingress and domain routing | **In use — staging Worker on branded domain** | Account workers.dev subdomain is `metadusk`; the staging URL is `https://trademate-staging.metadusk.workers.dev`. `trademate.cfd` and `www` are attached to `trademate-staging`; candidate `trademate` Worker is not promoted. `api` and `feed` are proxied through the `trademate-aws-staging` tunnel. |
| Amazon CloudFront | CDN | **Planned direction** | AWS target; cache only approved public assets/content. |
| Amazon RDS for PostgreSQL | Managed PostgreSQL | **In use — AWS target database** | PostgreSQL 18.1, private and encrypted. Source/target core rows matched at last comparison, but activity-table differences and migration-history verification remain open. Aurora remains an alternative, not deployed. |
| Amazon EC2 | API and exchange-feed compute | **In use — staging runtime** | API and exchange-feed services are running on the EC2 host under systemd; SSM is used for administration. ECS/Fargate remains an alternative, not the current runtime. |
| Amazon EKS | Kubernetes compute | **Alternative** | Do not choose by default unless measured operational requirements justify Kubernetes. |
| Amazon ElastiCache (Redis/Valkey) | Cache and coordination | **Planned candidate** | Never source of truth for contracts, audit history or financial records. |
| Amazon SQS | Durable queues | **Planned candidate** | Select semantics per asynchronous workload. |
| Amazon SNS | Pub/sub notifications | **Planned candidate** | Use only where fan-out semantics justify it. |
| Amazon EventBridge | Event routing/scheduling | **Planned candidate** | Avoid duplicate event infrastructure without a use case. |
| Amazon S3 | Private object/media storage | **Planned candidate** | Requires access control, encryption, signed URLs, malware scanning and retention/deletion policy. |
| AWS Secrets Manager | Secrets management | **In use** | `trademate/staging/api` is used for API runtime configuration; secret values must never be printed or committed. |
| AWS Systems Manager Parameter Store | Configuration/parameter management | **Partially configured / MT5 token pending** | SSM is available for host administration. The MT5 ingestion token and least-privilege parameter access are not yet configured for the feed service. |
| AWS API Gateway WebSocket | Managed WebSocket gateway | **Alternative — not deployed** | Current exchange-feed WebSocket runs as a Node service on EC2 behind Cloudflare Tunnel; API Gateway WebSocket is not the current ingress. |
| Google Cloud Platform (GCP) | Optional cloud alternative | **Alternative only** | Not a parallel default production platform. |
| Cloud Run | Managed compute | **GCP alternative** | Evaluate only if a measured case warrants GCP. |
| Google Kubernetes Engine (GKE) | Kubernetes compute | **GCP alternative** | Not default. |
| Cloud SQL for PostgreSQL | Managed PostgreSQL | **GCP alternative** | Alternative to RDS/Aurora. |
| Google Cloud CDN | CDN | **GCP alternative** | Alternative to CloudFront. |
| Memorystore | Redis-compatible cache | **GCP alternative** | Alternative to ElastiCache. |
| Pub/Sub | Messaging | **GCP alternative** | Alternative to AWS event/queue services depending on semantics. |
| Cloud Tasks | Managed task queues | **GCP alternative** | Alternative for task-delivery workloads. |
| Cloud Storage | Object storage | **GCP alternative** | Alternative to S3. |
| Secret Manager | Secrets management | **GCP alternative** | Alternative to AWS secrets services. |

## Security, compliance, audit and legal assurance

All names below are procurement/evaluation candidates unless separately evidenced as active. No engagement, certification or audit is implied.

| Provider / software | Purpose | Register status | Notes |
|---|---|---|---|
| Chainalysis | Blockchain wallet/address screening and transaction monitoring | **Evaluate — conditional** | Only before any legally approved crypto-transfer or wallet-risk workflow. |
| TRM Labs | Blockchain risk and transaction monitoring | **Evaluate — conditional** | Compare coverage, false positives, case management and jurisdiction fit. |
| Elliptic | Blockchain analytics and screening | **Evaluate — conditional** | Compare against Chainalysis and TRM Labs; no need to buy all three by default. |
| NCC Group | Independent security assessment / penetration testing | **Evaluate** | RFP, independence, scope, references, retest and cost. |
| Trail of Bits | Application, cryptography and smart-contract security | **Evaluate** | Specialist scope; smart-contract audit only if on-chain code is introduced. |
| Halborn | Blockchain and application security audits | **Evaluate** | Verify relevant scope and technical team. |
| Stingrai | Security assessment | **Evaluate** | Verify current capabilities, references and scope before procurement. |
| OWASP ZAP | Automated web/API security testing | **Evaluate / planned tooling** | Run safely in non-production; authenticated DAST requires controlled test accounts. |
| A-LIGN | SOC 2 audit/readiness | **Evaluate** | Verify auditor eligibility, scope, independence and report terms. |
| Schellman | SOC 2 audit/readiness | **Evaluate** | Compare with A-LIGN and qualified Big Four practices. |
| Big Four firms | Regulatory, SOC 2 readiness and assurance advisory/audit | **Evaluate as firm category** | Select a specific eligible practice through RFP; not a single vendor selection. |

## Account linking and community platforms

| Provider | Purpose | Register status | Notes |
|---|---|---|---|
| Google OAuth | External account linking | **Placeholder / not connected** | UI state is not an OAuth integration; requires consent, secure token handling and account-linking controls. |
| Telegram | Account linking/community | **Placeholder / not connected** | Distinguish community links from authenticated account linking. |
| X | Account linking/community | **Placeholder / not connected** | Distinguish community links from authenticated account linking. |

## Not yet selected / explicit capability gaps

- **KYC/KYB:** shortlist above; no provider selected or integrated for identity verification. Current three-step KYC UI is not a working verification service.
- **Email delivery:** provider must be confirmed from production configuration and deliverability evidence; do not infer a provider from email-verification code.
- **Payments / fiat rails / escrow:** no provider selected. Do not add until product scope, funds flow, licensing, custody responsibilities and jurisdictional legal advice are approved.
- **Wallet custody / deposits / transfers:** no custody, deposit, transfer or withdrawal provider is integrated. No withdraw feature should be represented as available.
- **Business registry fallback:** determine country-specific official sources and acceptable documentary/manual procedures where vendor coverage is incomplete.
- **Electronic signatures:** no e-signature vendor selected; contract agreement workflow must not be described as legally e-signed.
- **SMS / voice OTP:** no provider selected; assess only if a product requirement calls for it.


## Sports Transfer — football and basketball (first-release scope)

The product decision is to launch the Sports transfer/recruitment capability with football and basketball first, while keeping the domain model extensible to other sports. The entries below are **authoritative reference sources or evaluation candidates**, not confirmed commercial integrations or permissions.

| Provider / source | Sports capability | Register status | Acceptance / access gate |
|---|---|---|---|
| FIFA Transfer Matching System (TMS) | Official international football transfer administration | **Authoritative external process — access restricted; no integration assumed** | Do not assume a public API or TradeMate access. Confirm eligibility, authorization, permitted use and technical access directly with FIFA before any integration proposal. |
| FIFA member-association registration-period information | Football registration-window rules and dates | **Authoritative reference source — evaluate data access** | Build country/association/competition-specific calendars; confirm source freshness, gender/category distinctions, reuse rights and update process. |
| FIFA Regulations on the Status and Transfer of Players (RSTP) | Football transfer, registration, training compensation and solidarity framework | **Authoritative regulatory reference** | Version and jurisdiction/date control; obtain legal review before translating rules into automated eligibility or financial calculations. |
| FIFA Football Agent regulatory/licensing information | Football agent status and regulatory requirements | **Authoritative reference — verify current rules** | Agent verification must reflect current regulations and any suspensions/amendments; do not hardcode provisions without current legal review. |
| FIFA Clearing House | Training rewards settlement framework | **Official external process — no integration assumed** | TradeMate may track potential training compensation/solidarity items but must not claim to replace FIFA Clearing House or imply access to its systems. |
| Sportradar | Sports data, fixtures, statistics and related feeds | **Evaluate — commercial data candidate** | Confirm football and basketball coverage by competition/territory, player identifiers, historical depth, latency, licensing/display rights, pricing and API terms. |
| Stats Perform / Opta | Football and basketball statistics, performance and data feeds | **Evaluate — commercial data candidate** | Validate competition coverage, athlete identity matching, data definitions, redistribution rights, video/data rights, service levels and cost. |
| Basketball governing bodies and league rulebooks (including FIBA and relevant national leagues) | Basketball player movement, eligibility, transfer/clearance and competition rules | **Authoritative references — jurisdiction/competition specific** | Maintain versioned rule profiles; do not treat NBA, WNBA, FIBA or one national league's rules as universal. |
| NBA / WNBA and other league transaction/roster sources | Basketball contracts, trades, waivers, roster and transaction status | **Authoritative league sources — evaluate permitted data access** | Confirm public-data reuse/API terms, territory, update frequency and whether the source is authoritative for each competition. |
| Football league and federation registration sources | Domestic football registration and clearance status | **Authoritative references — country/competition specific** | Identify official source per association/competition; confirm access, update frequency and legal reuse. |
| Electronic-signature provider | Execution of employment/representation/transfer-related documents | **Not selected — capability gap** | Evaluate legal validity by jurisdiction, identity assurance, signer authority, evidence package, audit trail, data residency and retention. |
| Secure document verification / signing provider | Verification and secure exchange of player, club and agent documents | **Not selected — capability gap** | Assess authenticity checks, fraud controls, privacy, access controls and manual-review fallback; do not expose medical documents publicly. |
| Licensed sports data / video providers | Player performance, scouting and video evidence | **Not selected — capability gap** | Obtain explicit data/video licensing and redistribution rights; avoid scraping or unlicensed highlight distribution. |

| Official competition/registration data feeds | Versioned football and basketball window, roster, registration, trade, waiver and clearance status | **Capability gap — sources to map per competition** | Prefer official federation/league publications and authorized feeds; preserve source, timestamp, effective period and correction history. |
| Agent licensing and mandate verification sources | Verify agent credentials, registration and permitted representation | **Capability gap — jurisdiction-specific** | Use official registries where available; support documentary/manual verification and revalidation. |
| Global KYC/KYB and beneficial-owner verification | Player, representative and club identity/organization verification | **Evaluate — see global identity register** | Provider-neutral adapter; country-by-country coverage, manual fallback, privacy and biometric/legal review. |
| Electronic signature and trust-service provider | Legally valid signing, signer identity/authority, timestamps and tamper evidence | **Not selected — capability gap** | Compare jurisdictional legal validity, evidence export, long-term validation, APIs, audit, data residency and cost. |
| Private object storage and malware scanning | Sensitive identity, mandate, contract and medical-document storage | **Planned capability — provider selection follows cloud decision** | Encryption, tenant isolation, malware scanning, retention/deletion, legal hold and expiring least-privilege access. |
| Licensed video/scouting content providers | Player highlights, match footage and scouting evidence | **Not selected — licensing required** | No scraping or redistribution without explicit rights; manage territorial and competition restrictions. |
| Transactional email provider | Verification, deal-room and deadline notifications | **Not selected — audit current configuration first** | Delivery, bounce/complaint webhooks, reputation, global reach, templates, security and data-processing terms. |
| SMS/voice provider | Optional time-sensitive OTP and deadline alerts | **Not selected — optional capability** | Country reach, sender registration, delivery receipts, consent, anti-abuse and per-country pricing. |
| Calendar interoperability | Transfer-window and transaction-deadline subscriptions/export | **Evaluate — standards-first** | Prefer interoperable calendar feeds/export; avoid unnecessary personal calendar access. |
| Geocoding and time-zone data | Localized club locations, travel context and correct deadline display | **Evaluate — optional** | Minimize location precision; time-zone database must preserve historical and future rule changes. |
| Translation/localization provider | Multilingual global marketplace and translated support content | **Evaluate — optional** | Human review for legal/contract language; never machine-translate binding terms without approval. |
| Sanctions/PEP and adverse-media screening | Risk-based screening of organizations and relevant transaction parties | **Evaluate — legal/risk dependent** | Select only with jurisdictional legal basis, proportionate screening, false-positive review, appeal and retention controls. |
| Fraud, impersonation and document-authenticity tools | Fake clubs, forged IDs/mandates, duplicate identities and suspicious activity | **Evaluate — capability gap** | Human review, explainable decisions, appeal path and privacy impact assessment required. |
| Security monitoring and independent penetration testing | Protect identity, deal-room, document and transaction workflows | **Evaluate — see security register** | Include API, mobile/web, authorization boundaries, file upload, webhook and abuse-case testing. |

**Implementation guardrails**
- Separate football transfer/registration concepts from basketball trades, free agency, waivers, draft rights and league approval. Use sport- and competition-specific state machines.
- Treat governing-body and league sources as rule authorities; treat commercial data vendors as data suppliers, not sources of legal authority.
- Confirm every vendor's competition coverage, territory, athlete identity resolution, freshness, licensing, privacy, retention, pricing and API terms before procurement.
- Do not mark an athlete movement officially complete until the relevant league/federation/registration clearance state is evidenced. TradeMate's agreement status and official registration status must remain distinct.
- Maintain human/legal review for edge cases, minors, agent licensing, international clearance, salary-cap/CBA rules and regulatory changes.

## Mandatory build-time control: no integration gets skipped

Before resuming feature implementation, and whenever a new feature is planned:
1. Search this register and the current codebase/roadmap for an existing provider, SDK, API client, webhook, secret/config key or UI placeholder.
2. Classify every dependency as current/in-use, partially implemented, planned, candidate, alternative, placeholder or not selected.
3. Confirm country/jurisdiction coverage, data categories, data residency, retention/deletion, subprocessors, security controls, outage/fallback behaviour, pricing and contractual terms.
4. Record the product owner, technical owner, integration point, credential/configuration requirements (names only), test plan, acceptance evidence and renewal/cost owner before implementation.
5. Add provider contract tests, webhook signature/replay tests, timeout/retry/rate-limit tests, privacy/security review and operational monitoring as appropriate.
6. Update this register and cross-reference the relevant roadmap workstream in the same PR that adds or changes an integration.
7. Never describe a candidate as selected, an SDK as a complete integration, a CI pass as live acceptance, or a planned cloud service as deployed.

**Review gate:** this register must be checked during every future TradeMate build session before selecting the next task. The list is deliberately comprehensive based on providers and services currently named in the roadmap and project discussions; it must be extended when repository inspection or a new product decision identifies another dependency.
