import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorker } from 'tesseract.js';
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
  const paths = await verifyLocalTesseractRuntimeAssets(runtimeAssets);

  // Keep this direct engine assertion so a future adapter regression reports the
  // actual synthetic OCR output instead of collapsing every failure to null.
  const worker = await createWorker('eng', 1, {
    ...paths,
    cacheMethod: 'none',
    logger: () => undefined,
    errorHandler: () => undefined,
  });
  let directText = '';
  try {
    await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<' });
    const result = await worker.recognize(image, {
      rectangle: { left: 0, top: 192, width: 1200, height: 128 },
    }, { text: true });
    directText = result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
  const normalizedDirectText = directText.replace(/\r/g, '').split('\n')
    .map(line => line.replace(/\s/g, '').toUpperCase()).filter(Boolean).join('\n');
  assert.equal(normalizedDirectText, expectedLines.join('\n'),
    `direct Tesseract output was ${JSON.stringify(directText)}`);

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
  assert.equal(recognized, expectedLines.join('\n'));
});
