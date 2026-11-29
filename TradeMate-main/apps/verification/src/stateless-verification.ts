import { randomUUID } from 'node:crypto';
import type { CreateVerificationRequest, VerificationResult } from './contracts.js';
import { resolveCountryCoverage, type ApprovedProviderAdapter, type CountryCoverageRegistry } from './country-coverage.js';
import { executeProviderCheck } from './provider-execution.js';
import type { ProviderAdapter } from './provider-adapter.js';
import { validateCreateVerificationRequest } from './request-validation.js';

export interface StatelessVerificationOptions {
  /** Must come from a separately validated, trusted authorization context. */
  tenantId: string;
  request: CreateVerificationRequest;
  productId: string;
  registry: CountryCoverageRegistry;
  adapters: readonly (ApprovedProviderAdapter & ProviderAdapter)[];
  now?: () => Date;
}

/**
 * Execute one verification entirely within the request lifecycle.
 *
 * No case, result, evidence, provider response, idempotency record or audit
 * event is persisted. The returned result is delivered to the caller; Metadusk Identity
 * retains no result history. Provider adapters are required to be stateless
 * with respect to submitted identity data and must not log or persist it.
 */
export async function executeStatelessVerification(
  options: StatelessVerificationOptions,
): Promise<VerificationResult> {
  const { tenantId, registry, adapters } = options;
  const request = validateCreateVerificationRequest(options.request, (options.now ?? (() => new Date()))(), options.productId);
  if (typeof tenantId !== 'string' || tenantId.length < 1 || tenantId.length > 128 ||
      /[\u0000-\u001f\u007f]/.test(tenantId)) {
    throw new TypeError('A validated tenant context is required.');
  }
  if (!request || !request.subject || !request.consent?.captured ||
      !Number.isFinite(Date.parse(request.consent.capturedAt)) ||
      !request.consent.noticeVersion || request.consent.noticeVersion.length > 64) {
    throw new TypeError('A valid verification request and consent attestation are required.');
  }

  const now = options.now ?? (() => new Date());
  const createdAt = now();
  if (!(createdAt instanceof Date) || !Number.isFinite(createdAt.getTime())) {
    throw new TypeError('The request clock is invalid.');
  }

  const route = resolveCountryCoverage(registry, adapters, {
    countryCode: request.countryCode,
    productId: options.productId,
    subjectType: request.subject.type === 'individual' ? 'person' : 'business',
    assuranceLevel: 'standard',
    now: createdAt,
  });

  const adapter = adapters.find((candidate) => candidate.adapterKey === route.adapter.adapterKey);
  if (!adapter) throw new Error('The approved provider adapter is unavailable.');

  const verificationId = randomUUID();
  const check = await executeProviderCheck(adapter, request, {
    tenantId,
    verificationId,
    policyVersion: route.coverage.policyVersion,
    requestedAt: createdAt.toISOString(),
  });
  const completedAt = now();
  if (!(completedAt instanceof Date) || !Number.isFinite(completedAt.getTime())) {
    throw new TypeError('The request clock is invalid.');
  }

  return {
    id: verificationId,
    status: 'completed',
    outcome: check.outcome,
    countryCode: request.countryCode,
    policyVersion: route.coverage.policyVersion,
    createdAt: createdAt.toISOString(),
    updatedAt: completedAt.toISOString(),
    checks: [check],
  };
}
