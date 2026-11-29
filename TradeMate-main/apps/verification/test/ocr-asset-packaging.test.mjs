import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/package-tesseract-assets.mjs', import.meta.url));
const coreNames = [
  'tesseract-core.wasm.js',
  'tesseract-core-simd.wasm.js',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
];
const digest = value => createHash('sha256').update(value).digest('hex');

test('packages only local Tesseract assets matching the reviewed SHA-256 manifest', async () => {
  const root = await mkdtemp(join(tmpdir(), 'metadusk-ocr-package-'));
  const core = join(root, 'source-core');
  const lang = join(root, 'source-lang');
  const output = join(root, 'runtime');
  const worker = join(root, 'worker.min.js');
  const language = join(lang, 'eng.traineddata.gz');
  const coreContents = Object.fromEntries(coreNames.map((name, index) => [name, `core-${index}`]));
  const workerContents = 'synthetic-worker';
  const languageContents = 'synthetic-language-data';
  try {
    await Promise.all([mkdir(core), mkdir(lang)]);
    await Promise.all([
      writeFile(worker, workerContents),
      writeFile(language, languageContents),
      ...coreNames.map(name => writeFile(join(core, name), coreContents[name])),
    ]);
    const env = {
      ...process.env,
      METADUSK_TESSERACT_CORE_SOURCE: core,
      METADUSK_TESSERACT_WORKER_SOURCE: worker,
      METADUSK_TESSERACT_ENG_SOURCE: language,
      METADUSK_TESSERACT_ASSET_OUTPUT: output,
      METADUSK_TESSERACT_WORKER_SHA256: digest(workerContents),
      METADUSK_TESSERACT_ENG_SHA256: digest(languageContents),
      METADUSK_TESSERACT_CORE_WASM_JS_SHA256: digest(coreContents[coreNames[0]]),
      METADUSK_TESSERACT_CORE_SIMD_WASM_JS_SHA256: digest(coreContents[coreNames[1]]),
      METADUSK_TESSERACT_CORE_LSTM_WASM_JS_SHA256: digest(coreContents[coreNames[2]]),
      METADUSK_TESSERACT_CORE_SIMD_LSTM_WASM_JS_SHA256: digest(coreContents[coreNames[3]]),
    };
    const result = spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const manifest = JSON.parse(await readFile(join(output, 'runtime-assets.json'), 'utf8'));
    assert.equal(manifest.version, 1);
    assert.equal(manifest.integrity.workerSha256, digest(workerContents));
    assert.equal(await readFile(join(manifest.langPath, 'eng.traineddata.gz'), 'utf8'), languageContents);
    for (const name of coreNames) {
      assert.equal(await readFile(join(manifest.corePath, name), 'utf8'), coreContents[name]);
    }

    await writeFile(worker, 'tampered-worker');
    const rejected = spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /integrity manifest/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
