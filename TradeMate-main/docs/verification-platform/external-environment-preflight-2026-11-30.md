# External environment preflight — 2026-11-30

## Scope and safety

This is a read-only snapshot taken during the engineering preflight for PR #351. No AWS or Cloudflare configuration was changed. It is not a penetration test, runtime qualification, or proof of no-retention. Do not treat these observations as production approval.

The accepted privacy requirement remains strict no-persistence (Option A). Identity evidence and identity-related operational data must not be retained in databases, object storage, caches, queues, logs, traces, metrics, analytics, audit/history, replay/idempotency stores, backups, or third-party telemetry.

## AWS observations

- The connected AWS identity is able to identify the account and enumerate enabled regions.
- The only EC2 instance returned by the permitted inventory query was a running `t3.small` named `trademate-staging-backend` in `eu-north-1`.
- The instance is a shared TradeMate staging host and is **not** an approved or suitable Metadusk parser-isolation host. Do not install the Metadusk parser profile on it.
- The instance requires IMDSv2 tokens (`HttpTokens=required`) and has an encrypted 20 GiB gp3 root volume.
- Its security group allows SSH from one IPv4 /32 source and allows unrestricted IPv4 egress (`0.0.0.0/0`). Egress restriction and dependency allowlisting remain unqualified.
- EC2 instance inventory in other enabled regions was blocked by an explicit AWS Organizations service control policy denial for `ec2:DescribeInstances`. Therefore this is not a complete account-wide EC2 inventory and no conclusion is made about resources in those regions.
- No dedicated Metadusk host, installed systemd parser socket profile, or production runtime qualification was verified.

## Cloudflare observations

- The connected Cloudflare account contains the `trademate.cfd` zone.
- Worker scripts visible in the account include `trademate`, `trademate-staging`, and `persona-inspector`.
- The custom domains `trademate.cfd` and `www.trademate.cfd` are currently attached to the `trademate-staging` Worker service, with its environment reported as `production`. Confirm that this mapping is intentional and that the service name does not conceal a staging-only configuration.
- Zone settings observed: SSL mode `full`, `always_use_https=off`, `automatic_https_rewrites=on`, `security_level=medium`, and `waf=off`.
- The zone and account returned no Logpush jobs. The three inspected Worker script settings had `logpush=false`, no tail consumers, and `observability=null` in the script-settings API. The Cloudflare account observability usage endpoint reports the Free plan, `status=normal`, and `sample_rate=1`; this is an account quota/status response, not proof that no events are being recorded.
- Cloudflare's current Workers Logs documentation says newly created Workers have observability enabled by default; it documents up to 3 days of Workers Logs retention on the Free plan and up to 7 days on Paid. Cloudflare's Workers metrics documentation says historical Worker metrics can be inspected for up to 3 months and zone analytics for up to 30 days. The effective observability state of these existing Workers is unresolved because the API returned `observability=null`; do not interpret null or `logpush=false` as proof of zero retention.
- Strict no-persistence is therefore **not qualified for any identity traffic routed through Cloudflare Workers or zone analytics**. Before any identity traffic is introduced, the effective Worker observability/log/trace settings and account/zone analytics behavior must be independently established and made compatible with the no-persistence requirement. If Cloudflare retains unavoidable platform metrics for that traffic, the identity path must not traverse that Cloudflare telemetry boundary.
- References: [Workers Logs and retention](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [Workers metrics and analytics retention](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/), [Cloudflare observability datasets and retention](https://developers.cloudflare.com/observability/logs/datasets/).
- These settings and documentation are useful configuration signals only. They do **not** prove that Cloudflare platform analytics, request metadata, error telemetry, support tooling, or other provider-side systems retain no data. Strict no-retention still requires independent provider documentation/contractual evidence and configuration review.
- No Cloudflare configuration was changed.

## GitHub qualification snapshot

- PR #351 head at the time of inspection: `fd3da8c06c6fceab863b3205aff13afb003b4e9d`.
- All 12 check runs associated with that head completed successfully, including browser/API acceptance, migration integration, SAST/SCA/secrets scanning, API/web/Workers builds, AWS container builds, MT5/exchange-feed tests, PostgreSQL 16/18 role/RLS checks, CloudFormation lint, and the Vinext compatibility scan.
- The PR was open and GitHub reported it mergeable. It had no submitted independent reviews.
- The repository rulesets API returned an empty list. Reading classic branch protection returned HTTP 403 because the connected GitHub integration lacks access to that endpoint; classic branch protection therefore remains unverified from this connection.
- Private vulnerability reporting status was not verified through the available GitHub integration.

## Required next steps

1. Keep the shared `trademate-staging-backend` host untouched for Metadusk; provision and approve a separate, adequately sized host only after explicit owner approval.
2. Resolve the AWS Organizations policy/access path needed for a complete read-only inventory, or obtain an owner-provided inventory for the remaining regions.
3. Review Cloudflare HTTPS redirect and WAF posture with the TradeMate owner before making any changes. Confirm the custom-domain-to-`trademate-staging` mapping is intentional.
4. Independently establish Cloudflare and AWS no-retention behavior for every relevant telemetry, support, security, and platform subsystem. `logpush=false` is not sufficient evidence.
5. Configure and verify GitHub branch protection/rulesets, required checks, independent CODEOWNERS review, and private vulnerability reporting using an authorized repository-owner session.
6. Obtain independent security review, provider/legal approvals, issuer/key governance, identity-engine qualification, and external penetration testing before any production route is enabled.

## Release decision

**Not production-ready. Not approved for deployment.** CI success qualifies the checked commit in CI only. It does not qualify the production runtime, establish strict no-retention, or authorize merging or deployment.
