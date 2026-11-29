import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

function requiredPath(name) {
  const value = process.env[name];
  if (!value || !isAbsolute(value)) throw new Error(`${name} must be an absolute local path.`);
  return resolve(value);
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

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = prefix ? join(prefix, entry.name) : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(join(directory, entry.name), path));
    else if (entry.isFile()) files.push(path.split(/[\\/]/).join('/'));
    else throw new Error('Unsupported entry in Tesseract package.');
  }
  return files;
}

async function main() {
  const coreSource = requiredPath('METADUSK_TESSERACT_CORE_SOURCE');
  const workerSource = requiredPath('METADUSK_TESSERACT_WORKER_SOURCE');
  const languageSource = requiredPath('METADUSK_TESSERACT_ENG_SOURCE');
  const output = requiredPath('METADUSK_TESSERACT_ASSET_OUTPUT');
  const expectedLanguageDigest = requiredDigest('METADUSK_TESSERACT_ENG_SHA256');

  const corePackage = JSON.parse(await readFile(join(coreSource, 'package.json'), 'utf8'));
  const workerPackage = JSON.parse(await readFile(join(dirname(dirname(workerSource)), 'package.json'), 'utf8'));
  if (corePackage.version !== '7.0.0' || workerPackage.version !== '7.0.0') {
    throw new Error('Only the pinned Tesseract.js 7.0.0 worker and core packages are accepted.');
  }
  const [coreInfo, workerInfo, languageInfo] = await Promise.all([
    stat(coreSource), stat(workerSource), stat(languageSource),
  ]);
  if (!coreInfo.isDirectory() || !workerInfo.isFile() || !languageInfo.isFile() ||
      (await sha256(languageSource)) !== expectedLanguageDigest) {
    throw new Error('Tesseract source assets failed validation.');
  }

  const corePath = join(output, 'core');
  const langPath = join(output, 'lang');
  const workerPath = join(output, 'worker.min.js');
  const manifestPath = join(output, 'runtime-assets.json');
  const sourcePaths = [coreSource, dirname(workerSource), dirname(languageSource)].map(value => resolve(value));
  for (const source of sourcePaths) {
    const relativeSource = relative(source, output);
    if (relativeSource === '' || (!relativeSource.startsWith('..') && !relativeSource.startsWith('/'))) {
      throw new Error('Output directory must not be inside a Tesseract source directory.');
    }
  }

  await mkdir(output, { recursive: true });
  await Promise.all([
    rm(corePath, { recursive: true, force: true }),
    rm(langPath, { recursive: true, force: true }),
    rm(workerPath, { force: true }),
    rm(manifestPath, { force: true }),
  ]);
  await Promise.all([mkdir(langPath, { recursive: true })]);
  await cp(coreSource, corePath, { recursive: true });
  await Promise.all([
    copyFile(workerSource, workerPath),
    copyFile(languageSource, join(langPath, 'eng.traineddata.gz')),
  ]);

  const files = {
    'worker.min.js': await sha256(workerPath),
    'lang/eng.traineddata.gz': await sha256(join(langPath, 'eng.traineddata.gz')),
  };
  for (const file of await listFiles(corePath)) files[`core/${file}`] = await sha256(join(corePath, file));

  const manifest = { version: 1, corePath, langPath, workerPath, files };
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(manifestPath, manifestBytes, { mode: 0o600 });
  const manifestDigest = createHash('sha256').update(manifestBytes).digest('hex');
  process.stdout.write(`METADUSK_TESSERACT_ASSET_MANIFEST_SHA256=${manifestDigest}\n`);
}

main().catch(() => {
  process.stderr.write('Tesseract asset packaging failed: check local Tesseract 7 sources and the reviewed English-data SHA-256.\n');
  process.exitCode = 1;
});
