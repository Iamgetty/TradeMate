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
 * retains no result history. Evidence references are cleared in this process
 * after execution. Provider adapters must not log or persist submitted data.
 */
function clearRequestReferences(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  try {
    if ('subject' in value && value.subject && typeof value.subject === 'object' &&
        'reference' in value.subject && typeof value.subject.reference === 'string') {
      (value.subject as { reference: string }).reference = '';
    }
  } catch { /* Best-effort clearing for caller-owned or frozen objects. */ }
  if ('evidence' in value && Array.isArray(value.evidence)) {
    for (const item of value.evidence) {
      try {
        if (item && typeof item === 'object' && 'data' in item && typeof item.data === 'string') {
          (item as { data: string }).data = '';
        }
      } catch { /* Best-effort clearing for caller-owned or frozen objects. */ }
    }
  }
}

export async function executeStatelessVerification(
  options: StatelessVerificationOptions,
): Promise<VerificationResult> {
  const now = options.now ?? (() => new Date());
  let request: CreateVerificationRequest | undefined;
  try {
    request = validateCreateVerificationRequest(options.request, now(), options.productId);
    const { tenantId, registry, adapters } = options;
    if (typeof tenantId !== 'string' || tenantId.length < 1 || tenantId.length > 128 ||
        /[\u0000-\u001f\u007f]/.test(tenantId)) {
      throw new TypeError('A validated tenant context is required.');
    }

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
  } finally {
    // Best-effort reference clearing; managed runtimes do not guarantee physical erasure.
    // Clear the integrator's subject reference as well as submitted evidence.
    // Provider adapters may retain object references; those references must no
    // longer expose request identifiers or evidence after this call settles.
    if (request) clearRequestReferences(request);
    clearRequestReferences(options.request);
  }
}
