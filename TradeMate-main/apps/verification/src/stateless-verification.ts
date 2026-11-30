import { randomUUID } from 'node:crypto';
import type { CreateVerificationRequest, VerificationResult } from './contracts.js';
import { resolveCountryCoverage, type ApprovedProviderAdapter, type CountryCoverageRegistry } from './country-coverage.js';
import { executeProviderCheck } from './provider-execution.js';
import type { ProviderAdapter } from './provider-adapter.js';
import { validateCreateVerificationRequest } from './request-validation.js';
import { aggregateNativeOutcome, executeNativeVerificationPipeline, type NativeVerificationStage } from './native-verification-pipeline.js';
import { assertEngineQualificationScope, type EngineQualificationRecord } from './engine-qualification.js';

export interface StatelessVerificationOptions {
  /** Must come from a separately validated, trusted authorization context. */
  tenantId: string;
  request: CreateVerificationRequest;
  productId: string;
  registry: CountryCoverageRegistry;
  adapters: readonly (ApprovedProviderAdapter & ProviderAdapter)[];
  /** Optional local engines; face_match requests use these when all four stages are installed. */
  nativeVerificationStages?: readonly NativeVerificationStage[];
  nativeEngineQualifications?: readonly EngineQualificationRecord[];
  now?: () => Date;
  signal?: AbortSignal;
}

/**
 * Execute a verification entirely within the request lifecycle.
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
    request = await validateCreateVerificationRequest(options.request, now(), options.productId, options.signal);
    const { tenantId, registry, adapters } = options;
    if (typeof tenantId !== 'string' || tenantId.length < 1 || tenantId.length > 128 ||
        /[\u0000-\u001f\u007f]/.test(tenantId)) {
      throw new TypeError('A validated tenant context is required.');
    }

    const createdAt = now();
    if (!(createdAt instanceof Date) || !Number.isFinite(createdAt.getTime())) {
      throw new TypeError('The request clock is invalid.');
    }

    // Resolve the country/product approval gate before either provider-backed or
    // native execution. Native local engines must never bypass legal, privacy,
    // security, operations and country-route approvals.
    const usesNativePipeline = options.productId === 'kyc' && request.kind === 'face_match' && Boolean(options.nativeVerificationStages);
    const route = resolveCountryCoverage(registry, adapters, {
      countryCode: request.countryCode,
      productId: options.productId,
      subjectType: request.subject.type === 'individual' ? 'person' : 'business',
      assuranceLevel: 'standard',
      ...(usesNativePipeline ? {} : { verificationKind: request.kind }),
      now: createdAt,
    });

    const verificationId = randomUUID();

    // Native multi-stage path is opt-in through runtime injection. It currently
    // uses the bundled local passport MRZ OCR stage when explicitly injected; authenticity, face-match and liveness engines must still be supplied.
    if (options.productId === 'kyc' && request.kind === 'face_match' && options.nativeVerificationStages) {
      if (process.env.NODE_ENV === 'production') {
        assertEngineQualificationScope(options.nativeEngineQualifications ?? [], request.countryCode, options.productId,
          request.evidence.map(item => item.type));
      }
      const checks = await executeNativeVerificationPipeline(request, options.nativeVerificationStages, now, undefined, options.signal);
      const completedAt = now();
      if (!(completedAt instanceof Date) || !Number.isFinite(completedAt.getTime())) {
        throw new TypeError('The request clock is invalid.');
      }
      return {
        id: verificationId,
        status: 'completed',
        outcome: aggregateNativeOutcome(checks.map(item => item.outcome)),
        countryCode: request.countryCode,
        policyVersion: route.coverage.policyVersion,
        createdAt: createdAt.toISOString(),
        updatedAt: completedAt.toISOString(),
        checks,
      };
    }

    const adapter = adapters.find((candidate) => candidate.adapterKey === route.adapter.adapterKey);
    if (!adapter) throw new Error('The approved provider adapter is unavailable.');

    const check = await executeProviderCheck(adapter, request, {
      tenantId,
      verificationId,
      policyVersion: route.coverage.policyVersion,
      requestedAt: createdAt.toISOString(),
    }, undefined, options.signal);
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
    if (request) clearRequestReferences(request);
    clearRequestReferences(options.request);
  }
}
