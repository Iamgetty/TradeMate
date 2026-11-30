import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEvidenceInIsolatedProcess,
  EvidenceParserUnavailableError,
} from '../dist/evidence-validation-process.js';
import { OperationAbortedError } from '../dist/operation-timeout.js';
import { createSyntheticMrzPng } from './synthetic-mrz-png.mjs';

const validPng = createSyntheticMrzPng().toString('base64');

test('validates PNG containers in a disposable child process', async () => {
  const valid = await validateEvidenceInIsolatedProcess([
    { type: 'selfie', mediaType: 'image/png', data: validPng },
  ]);
  assert.equal(valid, true);

  const truncated = await validateEvidenceInIsolatedProcess([
    { type: 'selfie', mediaType: 'image/png', data: validPng.slice(0, -8) },
  ]);
  assert.equal(truncated, false);
});

test('rejects pre-aborted parser requests without starting work', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    validateEvidenceInIsolatedProcess([
      { type: 'selfie', mediaType: 'image/png', data: validPng },
    ], controller.signal),
    OperationAbortedError,
  );
});

test('kills a parser child that exceeds its hard deadline', async () => {
  await assert.rejects(
    validateEvidenceInIsolatedProcess([
      { type: 'selfie', mediaType: 'image/png', data: validPng },
    ], undefined, 1),
    EvidenceParserUnavailableError,
  );
});
