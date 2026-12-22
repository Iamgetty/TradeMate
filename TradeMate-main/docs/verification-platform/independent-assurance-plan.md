# Metadusk Identity independent assurance plan

**Status:** procurement and execution plan; no test has been represented as performed.

## Independent penetration test

Scope the exact release commit and deployment topology. The test provider must be independent, contractually authorized and given a synthetic environment. Require:

- API authentication/authorization, tenant isolation and privilege escalation testing.
- JWT/JWKS key rotation, issuer outage, cache behavior and token replay limitations.
- HTTP parser/request smuggling, framing, content-length/transfer-encoding, oversized and slow request tests.
- JPEG/PNG/PDF malformed, polyglot, parser exploit, decompression bomb and resource exhaustion corpus.
- SSRF, DNS rebinding, redirect, egress and cloud metadata access tests.
- Process boundary, no-network parser, cgroup, seccomp, filesystem, IPC and child-kill testing.
- Provider adapter error/redirect/timeout/secret-leak tests.
- No-persistence verification across app, reverse proxy, Cloudflare/AWS edge, logs, traces, crash reports, CI artifacts, backups and support tooling.
- Review of dependencies, image, SBOM, provenance, deployment IAM and release pipeline.

Deliverables: signed scope, tester independence/qualification, exact commit and image digest, methods, findings with severity/evidence, remediation plan, retest results and explicit residual-risk acceptance. Do not supply real identity evidence or production secrets.

## Document and biometric engine assurance

For each engine/stage, require an independent evaluator and lawful representative corpus. The report must identify exact engine binary/model digest, version, configuration, corpus provenance, sample counts, country/document coverage and operating point.

- Document authenticity: document-specific security-feature and tampering performance; false-accept/false-reject rates and confidence bounds.
- Face match: false-match and false-non-match rates, confidence bounds, subgroup analysis and threshold rationale.
- Liveness/PAD: attack presentation classes, attack instruments, APCER/BPCER and confidence bounds, plus independent evaluation.
- OCR/document detection: character and exact-line accuracy, MRZ checksum success, document coverage, image quality and failure analysis.

Synthetic tests verify software behavior; they do not establish biometric performance or legal suitability. Never upload real personal evidence to this repository or CI.

## Operational exercises

- Issuer signing-key rotation and compromise response.
- Provider outage, timeout, malformed response and provider breach notification.
- Runtime memory pressure, parser OOM/kill, API restart, rollback and fail-closed behavior.
- Suspected evidence retention/leakage response and verification that no identity evidence is available in logs, backups or support systems.
- AWS region/service outage and recovery with no identity-data backup.

## Approval record

Each assurance report must be reviewed by security, legal/privacy and product owners. Findings must be remediated or explicitly risk-accepted by an authorized owner. A report reference or checklist field alone is not evidence that the test occurred.
