# Metadusk Identity AWS and Cloudflare security preflight

**Read-only observation date:** 30 November 2026  
**Scope:** existing shared TradeMate staging account/host and connected Cloudflare account. This is not a Metadusk deployment assessment or approval. No resource was changed.

## AWS eu-north-1 observations

- One running EC2 instance was returned: shared TradeMate staging `t3.small`, 2 vCPU / 2 GiB. It is not approved as a Metadusk host.
- Instance metadata requires IMDSv2 tokens; metadata tags are disabled. The configured response hop limit is 1. This is generally appropriate for host-only access but would need explicit review if a future container workload needs IMDS access.
- The attached 20 GiB EBS root volume is encrypted with a customer-managed KMS key.
- The attached security group allows inbound TCP/22 only from a single IPv4 /32 address. Egress currently allows all protocols to `0.0.0.0/0`; no IPv6 egress rule was returned. This is a TradeMate host policy and must not be altered as part of Metadusk work without a separate impact review.
- The instance profile contains the SSM managed-instance policy plus TradeMate-specific inline policies. The read-only policy inspection found secret-read permissions for TradeMate staging, a migration-source secret and database administration secrets, plus CloudFormation change-set creation for the TradeMate staging foundation. This is shared TradeMate authority and is unsuitable for a Metadusk workload identity. Metadusk must use a separate least-privilege role with no access to TradeMate, migration or RDS secrets.
- The CloudTrail `DescribeTrails` result returned no trails in this region/account scope. Confirm organization-level CloudTrail and CloudTrail Lake/S3 delivery separately before concluding whether account-wide audit coverage exists.
- CloudWatch `ListMetrics` returned no CWAgent metrics. No evidence of guest memory/pressure monitoring was found in that namespace. Do not claim memory alerting or host capacity qualification.
- S3 `ListBuckets` returned no buckets for the connected AWS identity. This is not evidence that no buckets exist in other accounts or under other principals.

## Cloudflare observations

- The connected account exposes the `trademate.cfd` zone and the `trademate` and `trademate-staging` Workers.
- No Worker route was returned for that zone at preflight time.
- Both inspected TradeMate Workers reported Worker Logpush disabled; the zone Logpush job list was empty. This does not prove that all platform-level logs, analytics, Workers observability, tail sessions, request traces or other products are disabled.
- The connected account did not expose a Metadusk-specific Worker, route, binding or Durable Object namespace in this preflight. Do not add Metadusk bindings, routes, Durable Objects, rate-limit counters or secrets under the accepted strict no-persistence decision.
- Zone security level was reported as `medium`. This is a generic zone setting, not an assessment of WAF, managed rules, bot protections, API schema validation, cache behavior, TLS, origin restrictions or request-body logging.

## Required action before any Metadusk AWS/Cloudflare deployment

1. Obtain an explicitly approved, isolated AWS account/role or isolated workload identity. Never reuse the shared TradeMate instance profile.
2. Approve an egress allowlist for exact issuer/JWKS and contracted provider endpoints; block cloud metadata and arbitrary destinations from the parser. The API and parser must have separate network boundaries.
3. Confirm organization-level CloudTrail coverage and safe configuration-change audit controls. Do not send identity request content or provider payloads to audit systems.
4. Do not add retained CloudWatch/Cloudflare metrics, logs, traces or analytics under Option A. Qualify memory/CPU/PID/pressure with synthetic, non-retained load tests and ephemeral process inspection only; expose only minimal live health/readiness signals that contain no request-derived data.
5. Verify Cloudflare cache bypass, TLS, origin authentication, request-size enforcement, WAF/body logging and diagnostic settings on a Metadusk-specific hostname before any route is created. Ensure no request/response body, sensitive header or identity metadata is retained.
6. Keep Metadusk verification disabled and do not install Docker, change systemd, modify IAM, change security groups, alter Cloudflare settings, create routes, provision resources or activate secrets without separate explicit approval.

## Important interpretation

These observations concern existing TradeMate infrastructure. They are not permission to modify it, and they do not establish a secure Metadusk production environment. A new isolated deployment requires a separate reviewed design and explicit authorization.
