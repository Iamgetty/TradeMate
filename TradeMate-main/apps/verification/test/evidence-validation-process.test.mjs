import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEvidenceInIsolatedProcess,
  EvidenceParserUnavailableError,
} from '../dist/evidence-validation-process.js';
import { OperationAbortedError } from '../dist/operation-timeout.js';
import { createSyntheticMrzPng } from './synthetic-mrz-png.mjs';
import { createSyntheticPdf } from './synthetic-pdf.mjs';

const validPng = createSyntheticMrzPng().toString('base64');
const validPdf = createSyntheticPdf().toString('base64');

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

test('rejects oversized parser IPC before spawning and preserves parser capacity', async () => {
  const oversized = Array.from({ length: 4 }, () => ({
    mediaType: 'image/png',
    data: 'A'.repeat(4 * 1024 * 1024),
  }));
  assert.equal(await validateEvidenceInIsolatedProcess(oversized), false);
  assert.equal(await validateEvidenceInIsolatedProcess([
    { type: 'selfie', mediaType: 'image/png', data: validPng },
  ]), true);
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

test('bounds simultaneous parser child processes instead of queuing unbounded work', async () => {
  const request = [{ type: 'selfie', mediaType: 'image/png', data: validPng }];
  const results = await Promise.allSettled([
    validateEvidenceInIsolatedProcess(request),
    validateEvidenceInIsolatedProcess(request),
    validateEvidenceInIsolatedProcess(request),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 2);
  const rejected = results.find(result => result.status === 'rejected');
  assert.equal(rejected.reason instanceof EvidenceParserUnavailableError, true);
});


test('does not release parser capacity until aborted child processes have exited', async () => {
  const request = [{ type: 'selfie', mediaType: 'image/png', data: validPng }];
  const firstController = new AbortController();
  const secondController = new AbortController();
  const first = validateEvidenceInIsolatedProcess(request, firstController.signal);
  const second = validateEvidenceInIsolatedProcess(request, secondController.signal);

  firstController.abort();
  secondController.abort();

  await assert.rejects(
    validateEvidenceInIsolatedProcess(request),
    EvidenceParserUnavailableError,
  );
  await Promise.allSettled([first, second]);

  assert.equal(await validateEvidenceInIsolatedProcess(request), true);
});

test('rejects PDF documents containing executable open actions', async () => {
  const activeContent = createSyntheticPdf({
    catalogExtra: ' /OpenAction << /S /JavaScript /JS (app.alert) >>',
  });
  try {
    const valid = await validateEvidenceInIsolatedProcess([
      { type: 'government_id_front', mediaType: 'application/pdf', data: activeContent.toString('base64') },
    ]);
    assert.equal(valid, false);
  } finally {
    activeContent.fill(0);
  }
});

test('rejects PDF additional JavaScript action dictionaries', async () => {
  const activeAction = createSyntheticPdf({
    catalogExtra: ' /AA << /WC << /S /JavaScript /JS (app.alert) >> >>',
  });
  try {
    assert.equal(await validateEvidenceInIsolatedProcess([
      { type: 'government_id_front', mediaType: 'application/pdf', data: activeAction.toString('base64') },
    ]), false, 'additional JavaScript actions must be rejected');
  } finally {
    activeAction.fill(0);
  }
});

test('rejects interactive PDF form fields', async () => {
  const interactiveForm = createSyntheticPdf({
    catalogExtra: ' /AcroForm << /Fields [5 0 R] /NeedAppearances true /DA (/Helv 12 Tf 0 g) >>',
    pageExtra: ' /Annots [5 0 R]',
    extraObjects: ['5 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Tx /T (synthetic-field) /Rect [10 10 100 30] /P 3 0 R /V (synthetic-value) >>\nendobj\n'],
  });
  try {
    assert.equal(await validateEvidenceInIsolatedProcess([
      { type: 'government_id_front', mediaType: 'application/pdf', data: interactiveForm.toString('base64') },
    ]), false, 'interactive form fields must be rejected');
  } finally {
    interactiveForm.fill(0);
  }
});

test('rejects PDF embedded-file attachments', async () => {
  const attachment = createSyntheticPdf({
    catalogExtra: ' /Names << /EmbeddedFiles << /Names [(payload.bin) 5 0 R] >> >>',
    extraObjects: [
      '5 0 obj\n<< /Type /Filespec /F (payload.bin) /EF << /F 6 0 R >> >>\nendobj\n',
      '6 0 obj\n<< /Type /EmbeddedFile /Length 4 >>\nstream\nDATA\nendstream\nendobj\n',
    ],
  });
  try {
    assert.equal(await validateEvidenceInIsolatedProcess([
      { type: 'government_id_front', mediaType: 'application/pdf', data: attachment.toString('base64') },
    ]), false);
  } finally {
    attachment.fill(0);
  }
});

test('rejects arbitrary trailing payload after the PDF end marker', async () => {
  const polyglot = Buffer.concat([createSyntheticPdf(), Buffer.from('MZ executable payload')]);
  try {
    assert.equal(await validateEvidenceInIsolatedProcess([
      { type: 'government_id_front', mediaType: 'application/pdf', data: polyglot.toString('base64') },
    ]), false);
  } finally {
    polyglot.fill(0);
  }
});

test('rejects PDF documents above the page-count ceiling', async () => {
  const tooManyPages = createSyntheticPdf({ pageCount: 21 });
  try {
    assert.equal(await validateEvidenceInIsolatedProcess([
      { type: 'government_id_front', mediaType: 'application/pdf', data: tooManyPages.toString('base64') },
    ]), false);
  } finally {
    tooManyPages.fill(0);
  }
});

test('does not block the API event loop while a container is parsed', async () => {
  let eventLoopContinued = false;
  const parsing = validateEvidenceInIsolatedProcess([
    { type: 'selfie', mediaType: 'image/png', data: validPng },
  ]);
  await new Promise(resolve => setImmediate(() => {
    eventLoopContinued = true;
    resolve();
  }));
  assert.equal(eventLoopContinued, true);
  assert.equal(await parsing, true);
});

test('fully parses bounded PDF documents in the disposable child process', async () => {
  const valid = await validateEvidenceInIsolatedProcess([
    { type: 'government_id_front', mediaType: 'application/pdf', data: validPdf },
  ]);
  assert.equal(valid, true);

  const malformedPdf = Buffer.from('%PDF-1.4\nnot a PDF document').toString('base64');
  const rejected = await validateEvidenceInIsolatedProcess([
    { type: 'government_id_front', mediaType: 'application/pdf', data: malformedPdf },
  ]);
  assert.equal(rejected, false);
});
