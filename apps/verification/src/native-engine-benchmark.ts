import type { NativeVerificationStageKey, NativeVerificationStageResult } from './native-verification-pipeline.js';

export type SyntheticFixtureLabel = 'positive' | 'negative';

export interface SyntheticBenchmarkFixture {
  /** Synthetic-only fixture bytes. The harness never writes or returns them. */
  readonly synthetic: true;
  readonly label: SyntheticFixtureLabel;
  readonly bytes: Uint8Array;
}

export interface SyntheticBenchmarkAdapter {
  readonly key: NativeVerificationStageKey;
  /** Must process the supplied synthetic bytes transiently and must not retain or log them. */
  runSyntheticFixture(bytes: Uint8Array): Promise<NativeVerificationStageResult>;
}

export interface SyntheticBenchmarkMetrics {
  readonly stage: NativeVerificationStageKey;
  readonly fixtureCount: number;
  readonly positiveCount: number;
  readonly negativeCount: number;
  readonly trueAccepts: number;
  readonly falseRejects: number;
  readonly falseAccepts: number;
  readonly trueRejects: number;
  readonly inconclusivePositive: number;
  readonly inconclusiveNegative: number;
  /** Null when the denominator is zero; proportions are in [0, 1]. */
  readonly falseAcceptRate: number | null;
  readonly falseRejectRate: number | null;
  readonly inconclusiveRate: number | null;
}

/**
 * Runs an in-memory benchmark over explicitly synthetic fixtures.
 *
 * This is a contract/measurement harness, not proof that a fixture is synthetic,
 * not a model qualification, and not a production decision policy. Callers must
 * source fixtures from a reviewed synthetic corpus. Only aggregate counts leave
 * this function; no fixture bytes, per-fixture decisions, scores, or identifiers
 * are returned. Mutable Uint8Array fixture buffers are best-effort cleared on
 * every path after a fixture array is accepted.
 */
export async function runSyntheticStageBenchmark(
  adapter: SyntheticBenchmarkAdapter,
  fixtures: readonly SyntheticBenchmarkFixture[],
): Promise<SyntheticBenchmarkMetrics> {
  const positiveSignal: Record<NativeVerificationStageKey, string> = {
    document_detection: 'DOCUMENT_VALID',
    document_authenticity: 'DOCUMENT_AUTHENTICITY_CONFIRMED',
    face_match: 'FACE_MATCH',
    liveness: 'LIVENESS_CONFIRMED',
  };
  const negativeSignals: Record<NativeVerificationStageKey, ReadonlySet<string>> = {
    document_detection: new Set(['DOCUMENT_INVALID', 'DOCUMENT_EXPIRED', 'DOCUMENT_UNREADABLE']),
    document_authenticity: new Set(['DOCUMENT_AUTHENTICITY_FAILED']),
    face_match: new Set(['IDENTITY_MISMATCH', 'FACE_MISMATCH']),
    liveness: new Set(['LIVENESS_FAILED']),
  };

  if (!Array.isArray(fixtures)) {
    throw new TypeError('A bounded synthetic fixture array is required.');
  }

  try {
    if (!adapter || !Object.hasOwn(positiveSignal, adapter.key) ||
        fixtures.length === 0 || fixtures.length > 10_000) {
      throw new TypeError('A supported stage and a bounded synthetic fixture set are required.');
    }
    for (const fixture of fixtures) {
      if (!fixture || fixture.synthetic !== true || !(fixture.bytes instanceof Uint8Array) ||
          fixture.bytes.byteLength === 0 || fixture.bytes.byteLength > 5 * 1024 * 1024 ||
          (fixture.label !== 'positive' && fixture.label !== 'negative')) {
        throw new TypeError('The benchmark accepts only bounded, explicitly synthetic fixtures.');
      }
    }

    let positiveCount = 0, negativeCount = 0;
    let trueAccepts = 0, falseRejects = 0, falseAccepts = 0, trueRejects = 0;
    let inconclusivePositive = 0, inconclusiveNegative = 0;

    for (const fixture of fixtures) {
      if (fixture.label === 'positive') positiveCount++;
      else negativeCount++;

      let result: NativeVerificationStageResult;
      try {
        result = await adapter.runSyntheticFixture(fixture.bytes);
      } catch {
        throw new Error('Synthetic benchmark stage execution failed.');
      }
      if (!result || !['verified', 'not_verified', 'inconclusive', 'manual_review', 'not_supported'].includes(result.outcome) ||
          !Array.isArray(result.reasonCodes) || result.reasonCodes.length > 12 ||
          result.reasonCodes.some(code => typeof code !== 'string' || code.length > 64)) {
        throw new Error('Synthetic benchmark stage returned an invalid result.');
      }
      const codes = new Set(result.reasonCodes);
      const hasPositive = codes.has(positiveSignal[adapter.key]);
      const hasNegative = [...negativeSignals[adapter.key]].some(code => codes.has(code));
      if ((result.outcome === 'verified' && (!hasPositive || hasNegative)) ||
          (result.outcome === 'not_verified' && !hasNegative)) {
        throw new Error('Synthetic benchmark stage returned a contradictory decision.');
      }

      if (result.outcome === 'inconclusive' || result.outcome === 'manual_review' || result.outcome === 'not_supported') {
        if (fixture.label === 'positive') inconclusivePositive++;
        else inconclusiveNegative++;
      } else if (fixture.label === 'positive') {
        if (result.outcome === 'verified') trueAccepts++;
        else falseRejects++;
      } else if (result.outcome === 'verified') {
        falseAccepts++;
      } else {
        trueRejects++;
      }
    }

    const total = positiveCount + negativeCount;
    return {
      stage: adapter.key,
      fixtureCount: total,
      positiveCount,
      negativeCount,
      trueAccepts,
      falseRejects,
      falseAccepts,
      trueRejects,
      inconclusivePositive,
      inconclusiveNegative,
      falseAcceptRate: negativeCount ? falseAccepts / negativeCount : null,
      falseRejectRate: positiveCount ? falseRejects / positiveCount : null,
      inconclusiveRate: total ? (inconclusivePositive + inconclusiveNegative) / total : null,
    };
  } finally {
    for (const fixture of fixtures) {
      try {
        if (fixture?.bytes instanceof Uint8Array) fixture.bytes.fill(0);
      } catch { /* best-effort clearing */ }
    }
  }
}
