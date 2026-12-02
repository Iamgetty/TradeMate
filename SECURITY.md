# Security policy

## Reporting a vulnerability

Do not open a public issue or pull request containing exploit details, credentials, personal information or identity evidence.

Use GitHub's private vulnerability reporting feature for this repository when available. If it is unavailable, contact the repository owner through a verified private channel listed in the repository owner's GitHub profile and request a private security-reporting route. Do not send identity evidence, bearer tokens, provider secrets or production customer data.

Include only:
- affected component, version and commit;
- concise impact and reproducible steps using synthetic data;
- required preconditions and a proposed mitigation;
- whether the issue is known to be exploited.

## Response and disclosure

The maintainers will acknowledge a report, triage severity, coordinate remediation and agree on disclosure timing with the reporter. Do not publish details before a fix or an agreed disclosure date. No response-time SLA is promised by this policy.

## Scope and safe testing

- Test only systems and accounts you own or have explicit written authorization to assess.
- Do not access, copy, retain, transmit or publish real identity documents, biometric data, tokens, customer data or provider payloads.
- Do not perform denial-of-service, destructive testing, social engineering or production testing without explicit written authorization.
- Do not bypass provider or jurisdiction restrictions.

## Product security boundary

Metadusk Identity is not production-ready solely because code or CI tests pass. Production verification remains disabled until the documented issuer, provider, legal/privacy, runtime isolation, biometric/document assurance and independent security gates are approved.
