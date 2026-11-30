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
- A read-only CloudWatch `ListMetrics` query for the shared EC2 instance returned 23 standard `AWS/EC2` metric series, including CPU, network, EBS, metadata and status-check metrics. AWS documents EC2 basic monitoring as enabled by default; the `UnmonitorInstances` operation disables detailed monitoring, leaving basic monitoring in place. EC2 metric history is retained/aggregated for up to 15 months. These metrics belong to the existing TradeMate staging host, not a Metadusk workload, but demonstrate that a literal prohibition on all retained AWS metrics is not met by ordinary EC2 hosting. A dedicated EC2 instance would still publish basic metrics, so do not assume a new EC2 host can satisfy Option A.
- CloudWatch Logs inventory in `eu-north-1` returned the existing TradeMate RDS PostgreSQL log group `/aws/rds/instance/trademate-db/postgresql`, with 2,173,884 stored bytes and no per-group retention period reported. AWS documents CloudWatch Logs as retained indefinitely by default when no retention is configured. No log contents were read. This is TradeMate infrastructure and is not approved for Metadusk.
- EC2 instance inventory in other enabled regions was blocked by an explicit AWS Organizations service control policy denial for `ec2:DescribeInstances`. Therefore this is not a complete account-wide EC2 inventory and no conclusion is made about resources in those regions.
- No dedicated Metadusk host, installed systemd parser socket profile, or production runtime qualification was verified.
- References: [EC2 basic and detailed monitoring](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/manage-detailed-monitoring.html), [CloudWatch metric retention](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch_concepts.html), [CloudWatch Logs default retention](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html).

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
- The repository rulesets API returned an empty list, and the GitHub branch endpoint reports `main.protected=false`. The detailed classic branch-protection endpoint returned HTTP 403 because the connected GitHub integration lacks access to that endpoint. The repository tree contains no `CODEOWNERS` file. Therefore `main` is currently unprotected and there is no CODEOWNERS-based reviewer requirement.
- PR #351 has no submitted independent reviews or requested reviewers.
- Private vulnerability reporting status was not verified through the available GitHub integration.

## Required next steps

1. Keep the shared `trademate-staging-backend` host untouched for Metadusk. Do **not** provision another EC2 host for Metadusk under the literal Option A rule until the owner has approved an infrastructure model that resolves unavoidable AWS EC2 basic-metric retention; a separate EC2 instance does not remove that platform telemetry.
2. Resolve the AWS Organizations policy/access path needed for a complete read-only inventory, or obtain an owner-provided inventory for the remaining regions.
3. Review Cloudflare HTTPS redirect and WAF posture with the TradeMate owner before making any changes. Confirm the custom-domain-to-`trademate-staging` mapping is intentional.
4. Independently establish Cloudflare and AWS no-retention behavior for every relevant telemetry, support, security, and platform subsystem. `logpush=false` is not sufficient evidence.
5. Configure and verify GitHub branch protection/rulesets, required checks, independent CODEOWNERS review, and private vulnerability reporting using an authorized repository-owner session.
6. Obtain independent security review, provider/legal approvals, issuer/key governance, identity-engine qualification, and external penetration testing before any production route is enabled.

## Release decision

**Not production-ready. Not approved for deployment.** CI success qualifies the checked commit in CI only. It does not qualify the production runtime, establish strict no-retention, or authorize merging or deployment.

## Live PR follow-up — 2026-11-30

This addendum supersedes the stale PR-head and CODEOWNERS statements above where they conflict with the current branch snapshot.

- Current PR #351 head inspected: `66512d7ece564dd7d765c90540e3e140d25c08c5`.
- Current-head GitHub Actions runs inspected: TradeMate CI `46507617726`, Cloudflare frontend compatibility `46507617846`, AWS infrastructure template validation `46507617581`, and PostgreSQL security compatibility `46507617592`. All four runs completed successfully. TradeMate CI's eight jobs all completed successfully, including browser/API acceptance, database migration integration, SAST/SCA/secret scanning, AWS container builds, Cloudflare Workers build/runtime, MT5/exchange-feed tests and API TypeScript build.
- The feature branch now contains `.github/CODEOWNERS`. It assigns all listed sensitive paths to `@Iamgetty` only. This is a CODEOWNERS file, but it does **not** provide independent review; a second qualified owner/reviewer and enforceable required CODEOWNERS review remain outstanding.
- The prior preflight found `main.protected=false` and no repository rulesets. The connected GitHub integration cannot read the detailed branch-protection endpoint (HTTP 403), and this follow-up did not change repository governance. Treat branch protection, ruleset enforcement and private vulnerability reporting as **unverified/not completed**, not as configured.
- No AWS or Cloudflare configuration was changed. No host was provisioned, no parser profile was installed, no issuer/provider was activated, and no production route was enabled.

The four successful workflows qualify this inspected commit in CI only. They do not resolve the AWS EC2 basic-metric retention conflict, Cloudflare telemetry uncertainty, production runtime qualification, independent review, provider/legal approval or external assurance. Strict no-persistence Option A remains the controlling release constraint.


## Live read-only follow-up — 2026-11-30 20:45 UTC

This follow-up was performed after the preceding addendum. It is a narrow read-only check of the currently connected AWS and Cloudflare accounts; it does not change the earlier release decision.

### AWS access boundary

- `DescribeRegions` succeeded and returned 17 enabled regions.
- A fresh attempt to enumerate EC2 instances and CloudWatch log groups across those regions was blocked by explicit AWS Organizations service-control-policy denies for `ec2:DescribeInstances` and `logs:DescribeLogGroups` in the inspected regions. This session therefore cannot independently refresh the prior `eu-north-1` inventory or establish a complete current account-wide resource/retention inventory.
- This is an access-control limitation, not evidence that resources or retained telemetry are absent. Do not mark AWS no-retention or host inventory as verified from this attempt.

### Cloudflare account and Worker settings

- The connected account is `Metadusk Inc` (account ID is intentionally not repeated in this report).
- The account-level Worker script list returned `persona-inspector`, `trademate` and `trademate-staging`. No Worker named for the Metadusk Identity verification service appeared in this list. This is a script-name inventory only; it does not prove that no identity-related traffic or routing exists elsewhere.
- Read-only `GET` of script settings for `trademate` and `trademate-staging` returned `logpush=false`, `tail_consumers=null` and `observability=null` for both.
- The account returned empty lists for Workers observability destinations, Workers metrics exports and account Logpush jobs.
- These results establish only the currently exposed configuration values. In particular, `observability=null` is not proof that Workers Logs, traces, invocation metadata, platform metrics, zone analytics, support tooling or Cloudflare internal telemetry are disabled or non-retained. No payloads or log contents were queried.
- No Cloudflare settings, routes, scripts or deployments were changed.

### Updated release interpretation

- AWS resource inventory and AWS telemetry retention remain **unverified** because of explicit organization-policy denies.
- Cloudflare account-level Logpush/observability destinations were absent in the inspected APIs, and the two TradeMate Worker script settings returned the values above; nevertheless, effective Cloudflare platform and zone telemetry retention remains **unverified**.
- Strict no-persistence Option A remains unqualified. No identity traffic may be introduced on the basis of these checks.
