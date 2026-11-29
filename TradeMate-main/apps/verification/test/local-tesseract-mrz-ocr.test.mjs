import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalTesseractMrzExtractor } from '../dist/local-tesseract-mrz-ocr.js';

const mrz = [
  'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<',
  'L898902C36UTO7408122F1204159ZE184226B<<<<<10',
].join('\n');
const request = (mediaType = 'image/jpeg') => ({
  kind: 'government_id', countryCode: 'NG',
  subject: { reference: 'synthetic', type: 'individual' },
  consent: { captured: true, capturedAt: '2026-11-29T00:00:00Z', noticeVersion: 'test' },
  evidence: [{ type: 'government_id_front', mediaType, data: Buffer.from([0xff, 0xd8, 0xff, 0x00]).toString('base64') }],
});

test('local OCR returns only bounded two-line TD3-shaped text and always terminates its worker', async () => {
  let terminated = false;
  let receivedBuffer;
  const extractor = createLocalTesseractMrzExtractor(async () => ({
    recognize: async image => {
      receivedBuffer = image;
      return { data: { text: mrz } };
    },
    terminate: async () => { terminated = true; },
  }));
  assert.equal(await extractor(request()), mrz);
  assert.equal(terminated, true);
  assert.ok(receivedBuffer.every(byte => byte === 0));
});

test('rejects PDF input before creating an OCR worker', async () => {
  let created = false;
  const extractor = createLocalTesseractMrzExtractor(async () => {
    created = true;
    throw new Error('must not create worker');
  });
  assert.equal(await extractor(request('application/pdf')), null);
  assert.equal(created, false);
});

test('rejects oversized and non-MRZ OCR output and terminates worker', async () => {
  let terminated = 0;
  const extractor = createLocalTesseractMrzExtractor(async () => ({
    recognize: async () => ({ data: { text: 'X'.repeat(257) } }),
    terminate: async () => { terminated += 1; },
  }));
  assert.equal(await extractor(request()), null);
  assert.equal(terminated, 1);
});
