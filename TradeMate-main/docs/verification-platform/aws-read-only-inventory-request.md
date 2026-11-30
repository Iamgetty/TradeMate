# AWS read-only inventory request for Metadusk Identity

**Purpose:** establish an authoritative inventory before selecting a Metadusk Identity runtime or persistence service.

**Account under review:** the currently connected session identifies AWS account `661406600284`.

**Current blocker:** read-only discovery calls for RDS, DynamoDB, Lambda and ECS are denied by an AWS Organizations service control policy. Adding permissions to the assumed role alone will not override an explicit SCP deny. No SCP, IAM role, resource or infrastructure change is requested by this document.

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
