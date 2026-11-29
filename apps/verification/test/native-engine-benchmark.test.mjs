import test from 'node:test';
import assert from 'node:assert/strict';
import { runSyntheticStageBenchmark } from '../dist/native-engine-benchmark.js';

function fixture(label, byte) {
  return { synthetic: true, label, bytes: new Uint8Array([byte, byte + 1]) };
}
const positive = { outcome: 'verified', reasonCodes: ['FACE_MATCH'] };
const negative = { outcome: 'not_verified', reasonCodes: ['FACE_MISMATCH'] };

test('reports aggregate face-match error and inconclusive rates without per-fixture output', async () => {
  const fixtures = [fixture('positive', 1), fixture('positive', 3), fixture('negative', 5), fixture('negative', 7)];
  const seen = [];
  const metrics = await runSyntheticStageBenchmark({
    key: 'face_match',
    runSyntheticFixture: async bytes => {
      seen.push(bytes[0]);
      return bytes[0] === 1 ? positive : bytes[0] === 3
        ? { outcome: 'inconclusive', reasonCodes: ['INSUFFICIENT_EVIDENCE'] }
        : bytes[0] === 5 ? negative : positive;
    },
  }, fixtures);
  assert.deepEqual(metrics, {
    stage: 'face_match', fixtureCount: 4, positiveCount: 2, negativeCount: 2,
    trueAccepts: 1, falseRejects: 0, falseAccepts: 1, trueRejects: 1,
    inconclusivePositive: 1, inconclusiveNegative: 0,
    falseAcceptRate: 0.5, falseRejectRate: 0, inconclusiveRate: 0.25,
  });
  assert.equal('fixtureResults' in metrics, false);
  assert.ok(fixtures.every(item => item.bytes.every(byte => byte === 0)));
  assert.equal(seen.length, 4);
});

test('rejects non-synthetic, empty, oversized and unbounded fixture sets', async () => {
  const adapter = { key: 'liveness', runSyntheticFixture: async () => ({ outcome: 'inconclusive', reasonCodes: [] }) };
  await assert.rejects(() => runSyntheticStageBenchmark(adapter, [{ synthetic: false, label: 'positive', bytes: new Uint8Array([1]) }]));
  await assert.rejects(() => runSyntheticStageBenchmark(adapter, [{ synthetic: true, label: 'positive', bytes: new Uint8Array() }]));
  await assert.rejects(() => runSyntheticStageBenchmark(adapter, []));
  await assert.rejects(() => runSyntheticStageBenchmark(adapter, Array.from({ length: 10_001 }, () => fixture('positive', 1))));
});

test('clears valid fixture buffers when a later fixture fails validation', async () => {
  const first = fixture('positive', 21);
  await assert.rejects(() => runSyntheticStageBenchmark({
    key: 'face_match',
    runSyntheticFixture: async () => positive,
  }, [first, { synthetic: false, label: 'negative', bytes: new Uint8Array([23]) }]));
  assert.ok(first.bytes.every(byte => byte === 0));
});

test('rejects contradictory positive and negative engine decisions and clears fixtures', async () => {
  const item = fixture('negative', 9);
  await assert.rejects(() => runSyntheticStageBenchmark({
    key: 'liveness',
    runSyntheticFixture: async () => ({ outcome: 'verified', reasonCodes: ['LIVENESS_CONFIRMED', 'LIVENESS_FAILED'] }),
  }, [item]));
  assert.ok(item.bytes.every(byte => byte === 0));
});

test('converts engine exceptions to a generic error and clears all fixture buffers', async () => {
  const items = [fixture('positive', 11), fixture('negative', 13)];
  await assert.rejects(() => runSyntheticStageBenchmark({
    key: 'document_authenticity',
    runSyntheticFixture: async () => { throw new Error('sensitive fixture detail'); },
  }, items), error => {
    assert.equal(error.message, 'Synthetic benchmark stage execution failed.');
    assert.equal(error.message.includes('sensitive'), false);
    return true;
  });
  assert.ok(items.every(item => item.bytes.every(byte => byte === 0)));
});

test('returns null rates for absent class denominators', async () => {
  const metrics = await runSyntheticStageBenchmark({
    key: 'document_detection',
    runSyntheticFixture: async () => ({ outcome: 'not_verified', reasonCodes: ['DOCUMENT_INVALID'] }),
  }, [fixture('negative', 17)]);
  assert.equal(metrics.falseAcceptRate, 0);
  assert.equal(metrics.falseRejectRate, null);
});
