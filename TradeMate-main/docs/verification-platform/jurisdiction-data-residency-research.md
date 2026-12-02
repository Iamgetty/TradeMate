# Metadusk Identity first-wave jurisdiction and data-residency research

**Status:** Preliminary legal-research baseline — 29 November 2026  
**Scope:** Nigeria, Kenya, South Africa, Ghana, Egypt, Uganda, Rwanda and Senegal  
**Purpose:** Identify constraints that must be resolved before selecting a Metadusk Identity hosting region, database, backup location, observability provider or provider-subprocessor route.

> This is an architecture research aid, not a legal opinion or a determination that any proposed transfer is lawful. It does not approve a country, cloud region, provider, data flow or processing purpose. Obtain local counsel/regulator confirmation before production processing. The analysis must be refreshed against official gazettes and current regulator directions at the time of launch.

## Executive finding

A single assumption that all first-wave markets permit unrestricted central hosting is unsafe. The reviewed materials identify explicit cross-border transfer conditions in all or most markets, and a particularly strong local-storage requirement in Rwanda. A cloud region cannot be selected until the actual data flows (including support access, logs, backups, telemetry, disaster recovery and provider onward transfers) are mapped.

For architecture planning, treat identity evidence, biometric material, government identifiers and raw provider responses as **country-restricted/high-risk data**. The current Metadusk Identity persistence gate already excludes raw identity evidence from ordinary operational storage; this research reinforces that boundary.

## Preliminary country matrix

| Market | Primary legal source / authority | Transfer and storage position surfaced in reviewed sources | Architecture consequence / unresolved work |
|---|---|---|---|
| **Nigeria** | Nigeria Data Protection Act 2023 (NDPA), Part VIII ss. 41–43; Nigeria Data Protection Commission (NDPC); 2025 General Application and Implementation Directive (GAID), Art. 45 and Schedule 5 | Transfer from Nigeria requires an adequate protection route (law, binding corporate rules, contractual clauses, code or certification) or a statutory alternative ground. The Act requires the transfer basis and adequacy to be recorded. GAID says Schedule 5 is the interim guidance for assessing destination adequacy and other lawful transfer grounds pending a further regulatory instrument. | Do not assume a US/EU/African region is automatically adequate. Obtain the transfer assessment, applicable CBDTI/contract terms or other documented ground; confirm NDPC requirements and sector-specific rules. |
| **Kenya** | Data Protection Act 2019, Part VI ss. 48–49; Data Protection (General) Regulations 2021; Office of the Data Protection Commissioner (ODPC), Cross-border Transfer Guidance Notes (2026) | ODPC identifies appropriate safeguards, an adequacy decision, necessity or data-subject consent as transfer bases. Its 2026 guidance states that cross-border transfer of sensitive personal data requires explicit consent and confirmation of appropriate safeguards, reflected in transfer documentation. The guidance supplies standard clauses for legal instruments containing safeguards. | Treat biometric and other sensitive verification data as requiring enhanced review and explicit consent plus safeguards for cross-border transfer. Document onward transfers, subprocessors, security, audit, deletion and data-subject rights. Verify the current adequacy decisions and any sector-specific requirements. |
| **South Africa** | Protection of Personal Information Act 4 of 2013 (POPIA), s. 72; Information Regulator | A responsible party may not transfer personal information to a foreign third party unless the recipient is subject to an adequate law, binding corporate rules or binding agreement; the data subject consents; the transfer is necessary for specified contractual purposes; or another s. 72 exception applies. | A foreign cloud host or provider may be a recipient/third party depending on the processing arrangement. Establish controller/operator roles, the applicable s. 72 ground, onward-transfer protections and any additional sector rules. |
| **Ghana** | Data Protection Act 2012 (Act 843), including ss. 27 and 47–49; Data Protection Commission (DPC) | The reviewed Act requires controller registration. The registration application must identify recipients and the country or countries to which the applicant may transfer data. The Act's reviewed text does not present a dedicated cross-border-transfer chapter equivalent to the regimes in some other markets. This is not a conclusion that all transfers are unrestricted. | Confirm current DPC registration practice, any regulations/directives and whether the Commission expects safeguards, prior notification or approval for the intended processor/cloud arrangement. List all destinations and recipients accurately in registration materials. |
| **Egypt** | Personal Data Protection Law No. 151 of 2020, Arts. 14–15; Personal Data Protection Center (PDPC) | The law's cross-border chapter conditions transfer, storage or sharing abroad on a protection level no lower than the law and a licence/permit from the Center; Art. 15 provides limited exceptions with express consent. A 2026 English translation of Executive Regulations surfaced additional licence/permit and consent conditions, but the version reviewed is a law-firm translation rather than the official Arabic Gazette text. | Treat foreign hosting and foreign provider processing as requiring PDPC licensing/permit analysis. Obtain the official Arabic Executive Regulations, confirm commencement and licensing process, and have Egyptian counsel confirm the precise scope and exceptions before selecting any non-Egyptian region. |
| **Uganda** | Data Protection and Privacy Act 2019; Data Protection and Privacy Regulations 2021, reg. 30; Personal Data Protection Office (PDPO) | Regulation 30 says a controller, processor or collector must not process or store personal data outside Uganda unless it demonstrates adequate equivalent protection to the Office or obtains data-subject consent. Further transfer to or processing in a third country requires express consent. The Regulations also include Form 3, an undertaking not to process or store personal data outside Uganda. | Treat non-Ugandan processing/storage as a gated activity. Verify the PDPO adequacy-country notices and whether registration/undertakings or other approvals apply to Metadusk Identity and each customer. Map remote support and onward provider access as well as primary storage. |
| **Rwanda** | Law No. 058/2021 of 13 October 2021, Arts. 48–52; National Cyber Security Authority / Data Protection & Privacy Office (DPO) | Art. 50 states personal data is stored in Rwanda; storage outside Rwanda is permitted only where the controller or processor holds a valid registration certificate authorising foreign storage, issued by the supervisory authority. Art. 48 sets grounds for transfers outside Rwanda; Art. 49 requires a written contract defining parties' roles and responsibilities. | This is a direct local-storage constraint. Do not place Rwanda personal data in a foreign primary database, backup, log or evidence store without confirming the required certificate. Evaluate a Rwanda-local storage boundary or an approved foreign-storage registration before design approval. |
| **Senegal** | Law No. 2008-12 of 25 January 2008, Arts. 49–50; Commission des Données Personnelles (CDP) | Art. 49 conditions transfer to a third country on sufficient protection and requires prior information to the CDP. The CDP's current formalities page lists an authorisation-request form for sensitive-data processing and transfers to a third country. | Obtain CDP confirmation of the required declaration/authorisation route for each proposed flow, destination and data category. Confirm the current implementing decree and any applicable CDP deliberations before choosing hosting or provider locations. |

## Cross-market design implications

1. **Map data flows, not just database region.** Include primary storage, replicas, backups, object storage, queues, dead-letter payloads, logs, traces, support access, security monitoring, analytics, disaster recovery and provider/subprocessor access.
2. **Keep evidence out of the operational database.** Do not persist raw identity documents, biometric images/templates, national identifiers, end-user credentials or raw provider payloads in ordinary tables, logs, queues or dead-letter records. This is already a Metadusk Identity design constraint, not a substitute for local-law review.
3. **Treat remote access as a possible transfer.** Confirm whether support, SRE, security and provider personnel accessing data from another country trigger local transfer rules, even where the database itself remains local.
4. **Build country-aware routing and policy.** A request's country, data category, purpose, provider, recipient, hosting location and onward-transfer path must be evaluated before dispatch. Do not infer that a provider's claimed country coverage establishes lawful access.
5. **Make deletion and retention location-aware.** Apply retention/deletion to primary records, replicas, backups, exports, observability data and provider copies, subject to lawful retention and legal holds.
6. **Keep jurisdiction approvals separate from provider approvals.** A lawful cloud transfer does not authorise access to a national identity register, biometric source, company registry or regulated-sector database.

## Blocking questions before a hosting decision

- Which legal entity is the Metadusk Identity controller, processor or subprocessor for each customer deployment? Can customer tenants be controllers with Metadusk Identity acting only as processor, and where does Metadusk Identity independently determine purposes?
- Which first-wave countries are in the actual first launch, rather than commercial research only?
- Will Metadusk Identity process only opaque references and normalized outcomes, or will it ever transiently receive identifiers, images, biometrics or documents?
- Which countries will host primary records, backups, logs, support tooling and provider connectors?
- Which cloud/provider personnel can access personal data, and from which countries?
- For each country, what registration, transfer assessment, contract, consent, licence, permit, certificate or regulator filing is required?
- Are there sector rules (financial services, telecoms, credit reporting, national identity, AML) that impose additional localisation, access or retention conditions?
- What exact retention and deletion periods apply to each record class and each provider?

## Source register

Official or primary legal/regulator sources reviewed:

- Nigeria Data Protection Act 2023 (NDPC): https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf
- Nigeria NDPA General Application and Implementation Directive 2025 (NDPC): https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf
- Kenya ODPC, Guidance Notes for Cross-border Data Transfers (2026): https://odpc.go.ke/wp-content/uploads/2026/09/ODPC-%E2%80%93-Guidance-Notes-for-Cross-border-Data-Transfers.pdf
- Kenya Data Protection (General) Regulations 2021 (ODPC): https://www.odpc.go.ke/
- South Africa Protection of Personal Information Act 4 of 2013, s. 72 (Department of Justice): https://www.justice.gov.za/legislation/acts/2013-004.pdf
- Ghana Data Protection Act 2012 (Act 843), official government-hosted copy: https://cybersecurity.gov.gh/documents/Data_Protection_Act_2012.pdf
- Egypt Personal Data Protection Law No. 151 of 2020, Arts. 14–15: official Center portal https://pdpc.gov.eg/en/laws-regulations ; English translation consulted for research: https://www.legal500.com/intelligence/egypt/privacy/egypts-personal-data-protection-law-%28pdpl%29-english-translation
- Uganda Data Protection and Privacy Regulations 2021, reg. 30 (PDPO): https://pdpo.go.ug/media/2022/03/Data_Protection_and_Privacy_Regulations-2021.pdf
- Rwanda Law No. 058/2021, Arts. 48–52 (Data Protection & Privacy Office): https://dpo.gov.rw/dpp-law/sharing-transferstorage-and-retention-of-personal-data
- Senegal Law No. 2008-12 and regulatory texts (CDP): https://www.cdp.sn/legislation/textes-legislatifs and https://www.cdp.sn/legislation/textes-reglementaires
- Senegal CDP formalities (including third-country transfer authorisation form): https://www.cdp.sn/conformite/formalites

## Status

**Research baseline only.** No jurisdiction has been approved for production processing. No hosting region, database engine, cloud resource, provider, transfer instrument or production data flow is selected by this document. The persistence architecture gate remains closed pending owner decisions, authoritative infrastructure inventory and local legal review.
