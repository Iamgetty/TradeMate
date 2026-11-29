import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalTesseractMrzExtractor, createLocalTesseractTd3PassportStages } from '../dist/local-tesseract-mrz-ocr.js';

const mrz = [
  'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<',
  'L898902C36UTO7408122F1204159ZE184226B<<<<<10',
].join('\n');
const jpeg = (width = 256, height = 256) => Buffer.from([
  0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08,
  (height >> 8) & 0xff, height & 0xff,
  (width >> 8) & 0xff, width & 0xff,
  0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
  0xff, 0xd9,
]);
const runtimeAssets = { corePath: '/opt/metadusk/tesseract/tesseract-core.wasm.js', langPath: '/opt/metadusk/tesseract/lang', workerPath: '/opt/metadusk/tesseract/worker.min.js' };
const request = (mediaType = 'image/jpeg', image = jpeg()) => ({
  kind: 'government_id', countryCode: 'NG',
  subject: { reference: 'synthetic', type: 'individual' },
  consent: { captured: true, capturedAt: '2026-11-29T00:00:00Z', noticeVersion: 'test' },
  evidence: [{ type: 'government_id_front', mediaType, data: image.toString('base64') }],
});

test('local OCR returns only bounded two-line TD3-shaped text and always terminates its worker', async () => {
  let terminated = false;
  let receivedBuffer;
  let parameters;
  let recognitionOptions;
  const extractor = createLocalTesseractMrzExtractor(async () => ({
    setParameters: async value => { parameters = value; },
    recognize: async (image, options) => {
      receivedBuffer = image;
      recognitionOptions = options;
      return { data: { text: mrz } };
    },
    terminate: async () => { terminated = true; },
  }));
  assert.equal(await extractor(request()), mrz);
  assert.equal(parameters.tessedit_char_whitelist, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<');
  assert.deepEqual(recognitionOptions.rectangle, { left: 0, top: 153, width: 256, height: 103 });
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

test('rejects malformed or oversized image dimensions before creating a worker', async () => {
  let created = false;
  const extractor = createLocalTesseractMrzExtractor(async () => {
    created = true;
    throw new Error('must not create worker');
  });
  assert.equal(await extractor(request('image/jpeg', jpeg(5000, 256))), null);
  assert.equal(await extractor(request('image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00]))), null);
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


test('composes the local MRZ stage only with all three distinct remaining engines', () => {
  const stage = key => ({ key, run: async () => ({ outcome: 'inconclusive', reasonCodes: ['SOURCE_UNAVAILABLE'] }) });
  const stages = createLocalTesseractTd3PassportStages([
    stage('document_authenticity'), stage('face_match'), stage('liveness'),
  ], runtimeAssets);
  assert.deepEqual(stages.map(item => item.key), [
    'document_detection', 'document_authenticity', 'face_match', 'liveness',
  ]);
  assert.throws(() => createLocalTesseractTd3PassportStages([
    stage('document_authenticity'), stage('face_match'),
  ], runtimeAssets), /Three distinct/);
  assert.throws(() => createLocalTesseractTd3PassportStages([
    stage('document_authenticity'), stage('face_match'), stage('face_match'),
  ], runtimeAssets), /Three distinct/);
});


test('deadline covers worker startup and terminates a worker that arrives late', async () => {
  let terminated = false;
  const extractor = createLocalTesseractMrzExtractor(async () => {
    await new Promise(resolve => setTimeout(resolve, 25));
    return {
      recognize: async () => ({ data: { text: mrz } }),
      terminate: async () => { terminated = true; },
    };
  }, { timeoutMs: 5 });
  assert.equal(await extractor(request()), null);
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(terminated, true);
});

test('deadline terminates a worker while recognition is still running', async () => {
  let terminated = false;
  const extractor = createLocalTesseractMrzExtractor(async () => ({
    recognize: async () => new Promise(() => {}),
    terminate: async () => { terminated = true; },
  }), { timeoutMs: 5 });
  assert.equal(await extractor(request()), null);
  assert.equal(terminated, true);
});

test('rejects timeout settings that exceed the production ceiling', () => {
  assert.throws(() => createLocalTesseractMrzExtractor(async () => {
    throw new Error('not called');
  }, { timeoutMs: 10_001 }), /between 1 and 10000/);
});


test('does not start recognition after the deadline expires during worker configuration', async () => {
  let terminated = false;
  let recognitionStarted = false;
  const extractor = createLocalTesseractMrzExtractor(async () => ({
    setParameters: async () => new Promise(resolve => setTimeout(resolve, 25)),
    recognize: async () => {
      recognitionStarted = true;
      return { data: { text: mrz } };
    },
    terminate: async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
      terminated = true;
    },
  }), { timeoutMs: 5 });
  assert.equal(await extractor(request()), null);
  assert.equal(recognitionStarted, false);
  assert.equal(terminated, true);
});


test('rejects oversized base64 input before decoding or creating a worker', async () => {
  let created = false;
  const extractor = createLocalTesseractMrzExtractor(async () => {
    created = true;
    throw new Error('worker must not be created');
  });
  const oversized = request();
  oversized.evidence[0].data = 'A'.repeat(4 * Math.ceil((5 * 1024 * 1024) / 3) + 4);
  assert.equal(await extractor(oversized), null);
  assert.equal(created, false);
});


test('built-in OCR factory requires explicit local runtime assets and rejects remote URLs', () => {
  assert.throws(() => createLocalTesseractMrzExtractor(), /Local absolute Tesseract/);
  assert.throws(() => createLocalTesseractMrzExtractor(undefined, {
    runtimeAssets: { ...runtimeAssets, langPath: 'https://example.invalid/tessdata' },
  }), /Local absolute Tesseract/);
});
