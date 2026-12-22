# AWS read-only inventory request for Metadusk Identity

**Purpose:** establish an authoritative inventory before selecting a Metadusk Identity runtime or persistence service.

**Account under review:** the currently connected session identifies AWS account `661406600284`.

**Current blocker:** the inventory role can inspect the active eu-north-1 staging footprint, but an AWS Organizations service control policy explicitly denies EC2, ECS, RDS, Lambda and DynamoDB discovery in the other enabled regions. Adding permissions to the assumed role alone will not override an explicit SCP deny. The complete account-wide inventory therefore remains blocked. No SCP, IAM role, resource or infrastructure change is requested by this document.

## Read-only inventory snapshot — 30 November 2026

The connected session successfully confirmed the following in `eu-north-1`:

- One running staging EC2 host: `t3.small` (2 vCPUs, 2 GiB RAM), Amazon Linux 2023, SSM-managed and online; EC2 instance/system/EBS status checks passed.
- Root EBS volume: 20 GiB `gp3`, encrypted; approximately 15 GiB free at the time of the host check.
- Host services: TradeMate API, exchange-feed, Cloudflare Tunnel and the self-hosted GitHub Actions runner are active. The security group exposes SSH only from one IPv4 `/32`; no public application port is open.
- Host runtime: Node 22.23.4/npm 10.9.9 are the active system alternatives. Node 24.22.1 and npm 11.19.1 are also installed as `/usr/bin/node-24` and `/usr/bin/npm-24`; the global alternatives still point to Node 22. Docker is not installed. Metadusk Identity declares Node `>=24`, so a native systemd service can use the explicit Node 24 binary without changing the Node version used by existing TradeMate services.
- Host memory snapshot: about 1.9 GiB total, 580 MiB used and 1.0 GiB available, with no swap. The self-hosted runner used about 448 MiB at the snapshot; the existing API about 107 MiB; exchange-feed about 86 MiB; Cloudflare Tunnel about 31 MiB. These are point-in-time values, not a capacity/load qualification.
- CPU metrics over 24–29 November showed daily average utilization around 12–18%, with a maximum hourly value around 53%; CPU-credit balance remained high. CloudWatch has no `CWAgent` metrics for memory, so historical memory headroom cannot be established.
- One available RDS PostgreSQL 18.1 instance was found in this region; it is private, encrypted, single-AZ, with one-day automated backup retention. It is existing TradeMate infrastructure and is **not** approved for Metadusk Identity; the identity service remains stateless.
- ECS returned an empty cluster list in this region.

The region enumeration returned 17 enabled regions. Attempts to inventory EC2, ECS, RDS, Lambda and DynamoDB in the other 16 regions were explicitly denied by the organization SCP. Those regions are **unknown**, not empty. No write, deployment, secret read or database-row read was performed.

The current EC2 host must not receive the Metadusk service until an approved native systemd deployment profile explicitly uses `/usr/bin/node-24`, enforces cgroup CPU/memory/task limits, memory monitoring is established, and peak/adversarial resource tests demonstrate adequate headroom. Do not change the global Node alternatives: existing TradeMate services and the self-hosted runner currently use Node 22. The read-only snapshot alone does not authorize service creation or deployment.

## Requested inventory scope
The inventory should cover every enabled region in the confirmed hosting account and report resource identifiers, region, status, encryption, network placement and backup/recovery configuration where the APIs expose them. Do not read database rows, S3 object bodies, secret values, customer records or identity evidence.

### Required read-only API permissions

| Service | IAM actions | Purpose |
|---|---|---|
| STS | `sts:GetCallerIdentity` | Confirm the account and role used for the inventory |
| EC2 | `ec2:DescribeRegions` | Enumerate enabled regions |
| RDS | `rds:DescribeDBInstances`, `rds:DescribeDBClusters`, `rds:DescribeDBSubnetGroups`, `rds:DescribeDBSnapshots`, `rds:DescribeDBClusterSnapshots` | Inventory relational databases, placement and backup metadata |
| DynamoDB | `dynamodb:ListTables`, `dynamodb:DescribeTable`, `dynamodb:ListBackups` | Inventory tables, capacity/encryption metadata and backup metadata |
| Lambda | `lambda:ListFunctions` | Identify existing serverless runtime functions |
| ECS | `ecs:ListClusters`, `ecs:DescribeClusters`, `ecs:ListServices`, `ecs:DescribeServices` | Identify existing container runtime and service placement |
| S3 | `s3:ListAllMyBuckets`, `s3:GetBucketLocation`, `s3:GetBucketVersioning`, `s3:GetEncryptionConfiguration`, `s3:GetBucketPublicAccessBlock`, `s3:GetBucketPolicyStatus`, `s3:GetLifecycleConfiguration`, `s3:GetReplicationConfiguration`, `s3:GetBucketObjectLockConfiguration` | Inventory bucket locations and security, lifecycle, replication and retention configuration without reading objects |

For S3, `s3:ListAllMyBuckets` is account-level. Bucket configuration reads should be scoped to the buckets in the returned inventory. Do not grant `s3:GetObject` or `s3:PutObject`.

## Suggested execution and evidence

1. Confirm the account ID and assumed role with STS.
2. Enumerate enabled regions.
3. Run the listed regional discovery APIs in every enabled region.
4. For every listed resource, collect its describe/configuration response; do not infer details from list results alone.
5. Record each API as **success**, **empty**, or **access denied**. An access-denied result is unknown inventory, not an empty service.
6. Return the timestamp, account ID, role ARN, regions checked, API/action results and any pagination indicators.

An authorized organization administrator may either:
- provide a temporary read-only role/session with the required actions and an SCP path that permits these reads; or
- run the inventory from an already-authorized administrative read-only session and provide the resulting sanitized report.

If an SCP exception is considered, it should be narrowly scoped to the inventory role and read-only actions, reviewed by the AWS organization administrator, and removed or time-limited after the inventory. This request does not authorize changing the SCP.

## Explicit exclusions

- No database creation, schema, migration or data access.
- No object-body, secret-value, credential or customer-data reads.
- No writes, deployments, DNS, networking or service configuration changes.
- No selection of a database engine, AWS region or hosting architecture based solely on this inventory.

## Decision use

The inventory is evidence for the Metadusk Identity persistence architecture gate. It does not by itself approve a region or provider. Country launch scope, controller/processor roles, residency and transfer requirements, recovery objectives, security ownership and operational responsibility must also be approved before an engine is selected.
