import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

const coreNames = [
  'tesseract-core.wasm.js',
  'tesseract-core-simd.wasm.js',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
];

function requiredPath(name) {
  const value = process.env[name];
  if (!value || !isAbsolute(value)) throw new Error(`${name} must be an absolute local path.`);
  return value;
}

function requiredDigest(name) {
  const value = process.env[name];
  if (!value || !/^[a-f0-9]{64}$/i.test(value)) throw new Error(`${name} must be a SHA-256 digest.`);
  return value.toLowerCase();
}

async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function verifyFile(path, expected) {
  const info = await stat(path);
  if (!info.isFile() || (await sha256(path)) !== expected) {
    throw new Error('A Tesseract source asset failed integrity verification.');
  }
}

async function main() {
  const coreSource = requiredPath('METADUSK_TESSERACT_CORE_SOURCE');
  const workerSource = requiredPath('METADUSK_TESSERACT_WORKER_SOURCE');
  const languageSource = requiredPath('METADUSK_TESSERACT_ENG_SOURCE');
  const output = requiredPath('METADUSK_TESSERACT_ASSET_OUTPUT');

  const integrity = {
    workerSha256: requiredDigest('METADUSK_TESSERACT_WORKER_SHA256'),
    englishDataSha256: requiredDigest('METADUSK_TESSERACT_ENG_SHA256'),
    coreSha256: {
      'tesseract-core.wasm.js': requiredDigest('METADUSK_TESSERACT_CORE_WASM_JS_SHA256'),
      'tesseract-core-simd.wasm.js': requiredDigest('METADUSK_TESSERACT_CORE_SIMD_WASM_JS_SHA256'),
      'tesseract-core-lstm.wasm.js': requiredDigest('METADUSK_TESSERACT_CORE_LSTM_WASM_JS_SHA256'),
      'tesseract-core-simd-lstm.wasm.js': requiredDigest('METADUSK_TESSERACT_CORE_SIMD_LSTM_WASM_JS_SHA256'),
    },
  };

  const coreInfo = await stat(coreSource);
  if (!coreInfo.isDirectory()) throw new Error('Tesseract core source must be a directory.');
  await Promise.all([
    verifyFile(workerSource, integrity.workerSha256),
    verifyFile(languageSource, integrity.englishDataSha256),
    ...coreNames.map(name => verifyFile(join(coreSource, name), integrity.coreSha256[name])),
  ]);

  const corePath = join(output, 'core');
  const langPath = join(output, 'lang');
  const workerPath = join(output, 'worker.min.js');
  await mkdir(output, { recursive: true });
  await Promise.all([mkdir(langPath, { recursive: true })]);
  await cp(coreSource, corePath, { recursive: true, force: true });
  await Promise.all([
    copyFile(workerSource, workerPath),
    copyFile(languageSource, join(langPath, 'eng.traineddata.gz')),
  ]);

  const manifest = {
    version: 1,
    corePath,
    langPath,
    workerPath,
    integrity,
  };
  await writeFile(join(output, 'runtime-assets.json'), `${JSON.stringify(manifest, null, 2)}\\n`, { mode: 0o600 });
  process.stdout.write('Verified and packaged local Tesseract runtime assets.\\n');
}

main().catch(() => {
  process.stderr.write('Tesseract asset packaging failed: check local paths and the reviewed SHA-256 manifest.\\n');
  process.exitCode = 1;
});
