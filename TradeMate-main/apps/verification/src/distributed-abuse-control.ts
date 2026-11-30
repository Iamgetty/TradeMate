/**
 * Distributed abuse-control boundary for multi-instance deployments.
 *
 * Implementations must provide atomic rate decisions and leased concurrency
 * reservations shared across service replicas. Tenant/product keys come only
 * from validated OIDC authorization; never from request headers or body.
 * The store may retain short-lived operational counters/leases only, not
 * identity evidence, verification results or provider payloads.
 */
export interface DistributedRateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface DistributedConcurrencyLease {
  /** Idempotent release. Expired leases must be reclaimed by the backing store. */
  release(): Promise<void>;
}

export interface DistributedAbuseControl {
  consumeRequest(tenantId: string, productId: string): Promise<DistributedRateLimitDecision>;
  acquireExecution(tenantId: string, productId: string): Promise<DistributedConcurrencyLease | undefined>;
}
