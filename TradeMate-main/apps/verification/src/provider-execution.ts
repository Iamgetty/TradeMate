import { ALLOWED_OUTCOMES, type CreateVerificationRequest, type VerificationCheckResult } from './contracts.js';
import { assertAdapterSupports, type ProviderAdapter, type ProviderVerificationContext } from './provider-adapter.js';

export class ProviderExecutionError extends Error {
  constructor() {
    super('The verification provider could not complete this check.');
    this.name = 'ProviderExecutionError';
  }
}

// Provider-supplied strings must never be copied into a response merely because
// they look code-like: identifiers can be embedded in otherwise valid strings.
export const ALLOWED_REASON_CODES: ReadonlySet<string> = new Set([
  'DOCUMENT_VALID',
  'DOCUMENT_INVALID',
  'DOCUMENT_EXPIRED',
  'DOCUMENT_UNREADABLE',
  'IDENTITY_MATCH',
  'IDENTITY_MISMATCH',
  'FACE_MATCH',
  'FACE_MISMATCH',
  'LIVENESS_CONFIRMED',
  'LIVENESS_FAILED',
  'RECORD_FOUND',
  'RECORD_NOT_FOUND',
  'OWNERSHIP_CONFIRMED',
  'OWNERSHIP_MISMATCH',
  'INSUFFICIENT_EVIDENCE',
  'DATA_MISMATCH',
  'MANUAL_REVIEW_REQUIRED',
  'SOURCE_UNAVAILABLE',
  'CONSENT_REQUIRED',
]);

/**
 * Execute one provider check outside any database transaction.
 *
 * The adapter boundary is deliberately narrow: provider output is validated
 * and rebuilt from an allowlisted result vocabulary before it can enter
 * Metadusk Identity's domain model. Raw provider payloads and arbitrary
 * provider error messages are discarded.
 */
export async function executeProviderCheck(
  adapter: ProviderAdapter,
  request: CreateVerificationRequest,
  context: ProviderVerificationContext,
): Promise<VerificationCheckResult> {
  assertAdapterSupports(adapter, request.countryCode, request.kind);

  let result: VerificationCheckResult;
  try {
    result = await adapter.verify(request, context);
  } catch {
    // Provider exceptions can contain credentials, identifiers or raw payloads.
    throw new ProviderExecutionError();
  }

  if (
    !result ||
    result.check !== request.kind ||
    !ALLOWED_OUTCOMES.includes(result.outcome) ||
    typeof result.checkedAt !== 'string' ||
    !Number.isFinite(Date.parse(result.checkedAt)) ||
    !Array.isArray(result.reasonCodes) ||
    result.reasonCodes.length > 32 ||
    !result.reasonCodes.every((code) => typeof code === 'string' && ALLOWED_REASON_CODES.has(code)) ||
    !result.source ||
    result.source.provider !== adapter.key
  ) {
    throw new ProviderExecutionError();
  }

  return {
    check: request.kind,
    outcome: result.outcome,
    reasonCodes: [...result.reasonCodes],
    checkedAt: new Date(result.checkedAt).toISOString(),
    source: { provider: adapter.key },
  };
}
