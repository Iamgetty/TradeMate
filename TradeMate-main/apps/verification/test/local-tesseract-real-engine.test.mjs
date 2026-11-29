import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import {
  createLocalTesseractMrzExtractor,
  verifyLocalTesseractRuntimeAssets,
} from '../dist/local-tesseract-mrz-ocr.js';

const enabled = process.env.METADUSK_TESSERACT_QUALIFICATION === '1';

test('real local Tesseract engine recognizes a synthetic MRZ fixture offline', { skip: !enabled }, async () => {
  const fixturePath = process.env.METADUSK_TESSERACT_FIXTURE_PATH;
  const manifestPath = process.env.METADUSK_TESSERACT_ASSET_MANIFEST_PATH;
  const manifestSha256 = process.env.METADUSK_TESSERACT_ASSET_MANIFEST_SHA256;
  assert.ok(typeof fixturePath === 'string' && isAbsolute(fixturePath), 'an absolute synthetic fixture path is required');
  assert.ok(typeof manifestPath === 'string' && isAbsolute(manifestPath));
  assert.match(manifestSha256 ?? '', /^[a-f0-9]{64}$/i);

  const image = await readFile(fixturePath);
  assert.ok(image.length > 0 && image.length <= 5 * 1024 * 1024, 'fixture must be at most 5 MiB');
  const extension = fixturePath.toLowerCase();
  const mediaType = extension.endsWith('.png') ? 'image/png'
    : extension.endsWith('.jpg') || extension.endsWith('.jpeg') ? 'image/jpeg' : null;
  assert.ok(mediaType, 'synthetic fixture must be PNG or JPEG');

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
      mediaType,
      data: image.toString('base64'),
    }],
  });
  assert.ok(recognized, 'real OCR must produce two valid 44-character MRZ lines');
  const lines = recognized.split('\\n');
  assert.equal(lines.length, 2);
  assert.ok(lines.every(line => line.length === 44 && /^[A-Z0-9<]+$/.test(line)));
});
