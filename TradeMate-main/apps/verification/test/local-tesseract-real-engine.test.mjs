import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLocalTesseractMrzExtractor,
  verifyLocalTesseractRuntimeAssets,
} from '../dist/local-tesseract-mrz-ocr.js';
import { createSyntheticMrzPng } from './synthetic-mrz-png.mjs';

const enabled = process.env.METADUSK_TESSERACT_QUALIFICATION === '1';
const expectedLines = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<<<<<<<<',
  '9876543210ZYXWVUTSRQPONMLKJIHGFEDCBA<<<<<<<<',
];

test('real local Tesseract engine exactly recognizes the non-personal synthetic MRZ fixture offline', { skip: !enabled }, async () => {
  const manifestPath = process.env.METADUSK_TESSERACT_ASSET_MANIFEST_PATH;
  const manifestSha256 = process.env.METADUSK_TESSERACT_ASSET_MANIFEST_SHA256;
  assert.ok(typeof manifestPath === 'string' && manifestPath.startsWith('/'), 'an absolute local asset manifest path is required');
  assert.match(manifestSha256 ?? '', /^[a-f0-9]{64}$/i);

  const image = createSyntheticMrzPng();
  assert.ok(image.length > 0 && image.length <= 5 * 1024 * 1024);
  const runtimeAssets = { manifestPath, manifestSha256 };
  await verifyLocalTesseractRuntimeAssets(runtimeAssets);
  const extractor = createLocalTesseractMrzExtractor(undefined, { runtimeAssets });
  const recognized = await extractor({
    kind: 'government_id',
    countryCode: 'ZZ',
    subject: { reference: 'synthetic-qualification-fixture', type: 'individual' },
    consent: { captured: true, capturedAt: '2026-01-01T00:00:00.000Z', noticeVersion: 'synthetic-test' },
    evidence: [{
      type: 'government_id_front',
      mediaType: 'image/png',
      data: image.toString('base64'),
    }],
  });
  assert.equal(recognized, expectedLines.join('\\n'));
});
