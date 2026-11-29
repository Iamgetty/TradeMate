import { createWorker } from 'tesseract.js';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { CreateVerificationRequest } from './contracts.js';
import { createTd3MrzValidationStage, type MrzTextExtractor } from './native-mrz-stage.js';
import type { NativeVerificationStage } from './native-verification-pipeline.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_IMAGE_BYTES / 3);
const MAX_OCR_TEXT_LENGTH = 256;
const OCR_TIMEOUT_MS = 10_000;
const MAX_IMAGE_DIMENSION = 4096;
const MAX_IMAGE_PIXELS = 12_000_000;
const MRZ_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
const CORE_ASSET_FILES = [
  'tesseract-core.wasm.js',
  'tesseract-core-simd.wasm.js',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js',
] as const;

/** Narrow worker contract permits deterministic tests without loading WASM or language data. */
export interface LocalOcrWorker {
  setParameters?(parameters: Record<string, string>): Promise<unknown>;
  recognize(image: Buffer, options?: Record<string, unknown>, output?: { text: boolean }): Promise<{ data: { text?: string } }>;
  terminate(): Promise<unknown>;
}

export type LocalOcrWorkerFactory = () => Promise<LocalOcrWorker>;

export interface LocalOcrRuntimeAssets {
  /** Directory containing all four Tesseract.js-core 7 build variants. */
  corePath: string;
  /** Directory containing the pinned eng.traineddata.gz file. */
  langPath: string;
  /** Absolute path to the Tesseract.js 7 worker.min.js file. */
  workerPath: string;
  /** SHA-256 digests supplied by the deployment's reviewed, immutable manifest. */
  integrity: {
    workerSha256: string;
    englishDataSha256: string;
    coreSha256: Record<(typeof CORE_ASSET_FILES)[number], string>;
  };
}

export interface LocalOcrOptions {
  /** May shorten the production deadline for tests; cannot extend the 10-second ceiling. */
  timeoutMs?: number;
  /** Required when using the built-in Tesseract factory; never defaults to a remote CDN. */
  runtimeAssets?: LocalOcrRuntimeAssets;
}

function isSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * Verifies local runtime asset types and SHA-256 digests before Tesseract starts.
 * The checksum values must come from the deployment's reviewed, immutable manifest.
 */
export async function verifyLocalTesseractRuntimeAssets(assets: LocalOcrRuntimeAssets): Promise<void> {
  const paths = [assets?.corePath, assets?.langPath, assets?.workerPath];
  if (!paths.every(value => typeof value === 'string' && value.length > 0 && isAbsolute(value) &&
      !/^[a-z][a-z0-9+.-]*:\/\//i.test(value))) {
    throw new TypeError('Local absolute Tesseract runtime asset paths are required.');
  }
  if (!isSha256(assets.integrity?.workerSha256) ||
      !isSha256(assets.integrity?.englishDataSha256) ||
      !CORE_ASSET_FILES.every(name => isSha256(assets.integrity?.coreSha256?.[name]))) {
    throw new TypeError('A complete SHA-256 manifest for Tesseract runtime assets is required.');
  }
  try {
    const [coreInfo, langInfo, workerInfo] = await Promise.all([
      stat(assets.corePath), stat(assets.langPath), stat(assets.workerPath),
    ]);
    if (!coreInfo.isDirectory() || !langInfo.isDirectory() || !workerInfo.isFile()) {
      throw new Error('Invalid Tesseract runtime asset layout.');
    }
    const files = [
      { path: assets.workerPath, expected: assets.integrity.workerSha256 },
      { path: join(assets.langPath, 'eng.traineddata.gz'), expected: assets.integrity.englishDataSha256 },
      ...CORE_ASSET_FILES.map(name => ({
        path: join(assets.corePath, name),
        expected: assets.integrity.coreSha256[name],
      })),
    ];
    for (const file of files) {
      const info = await stat(file.path);
      if (!info.isFile() || (await sha256File(file.path)).toLowerCase() !== file.expected.toLowerCase()) {
        throw new Error('Tesseract runtime asset integrity check failed.');
      }
    }
  } catch {
    throw new Error('Tesseract runtime assets are missing, malformed or failed integrity verification.');
  }
}

function readImageDimensions(image: Buffer, mediaType: string): { width: number; height: number } | null {
  let width = 0;
  let height = 0;
  if (mediaType === 'image/png') {
    if (image.length < 24 || image.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
    width = image.readUInt32BE(16);
    height = image.readUInt32BE(20);
  } else {
    if (image.length < 4 || image[0] !== 0xff || image[1] !== 0xd8) return null;
    let offset = 2;
    while (offset + 4 <= image.length) {
      if (image[offset] !== 0xff) return null;
      while (offset < image.length && image[offset] === 0xff) offset++;
      if (offset >= image.length) return null;
      const marker = image[offset++]!;
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > image.length) return null;
      const segmentLength = image.readUInt16BE(offset);
      if (segmentLength < 2 || offset + segmentLength > image.length) return null;
      const isStartOfFrame = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker);
      if (isStartOfFrame) {
        if (segmentLength < 8) return null;
        height = image.readUInt16BE(offset + 3);
        width = image.readUInt16BE(offset + 5);
        break;
      }
      offset += segmentLength;
    }
  }
  if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION ||
      height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) return null;
  return { width, height };
}

/**
 * Creates a per-request, local Tesseract.js MRZ extractor.
 * Evidence is passed as an in-memory Buffer; no evidence path or logger is configured.
 * The built-in factory requires explicit absolute local paths for worker, core and language
 * assets. Remote URLs are rejected, preventing Tesseract's implicit CDN asset downloads.
 * cacheMethod=none disables traineddata disk caching.
 */
export function createLocalTesseractMrzExtractor(
  createWorkerForRequest?: LocalOcrWorkerFactory,
  options: LocalOcrOptions = {},
): MrzTextExtractor {
  const timeoutMs = options.timeoutMs ?? OCR_TIMEOUT_MS;
  const assets = options.runtimeAssets;
  if (!createWorkerForRequest) {
    if (!assets || ![assets.corePath, assets.langPath, assets.workerPath].every(
      value => typeof value === 'string' && value.length > 0 && isAbsolute(value) &&
        !/^[a-z][a-z0-9+.-]*:\/\//i.test(value),
    ) || !isSha256(assets.integrity?.workerSha256) ||
      !isSha256(assets.integrity?.englishDataSha256) ||
      !CORE_ASSET_FILES.every(name => isSha256(assets.integrity?.coreSha256?.[name]))) {
      throw new TypeError('Local Tesseract paths and a complete SHA-256 integrity manifest are required.');
    }
    let integrityCheck: Promise<void> | undefined;
    createWorkerForRequest = async () => {
      integrityCheck ??= verifyLocalTesseractRuntimeAssets(assets);
      await integrityCheck;
      return createWorker('eng', 1, {
        corePath: assets.corePath,
        langPath: assets.langPath,
        workerPath: assets.workerPath,
        cacheMethod: 'none',
        logger: () => undefined,
        errorHandler: () => undefined,
      }) as unknown as LocalOcrWorker;
    };
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > OCR_TIMEOUT_MS) {
    throw new RangeError('OCR timeout must be between 1 and 10000 milliseconds.');
  }
  return async (request: CreateVerificationRequest): Promise<string | null> => {
    const evidence = request.evidence.find(item => item.type === 'government_id_front');
    if (!evidence || (evidence.mediaType !== 'image/jpeg' && evidence.mediaType !== 'image/png') ||
        typeof evidence.data !== 'string' || evidence.data.length === 0 ||
        evidence.data.length > MAX_BASE64_LENGTH) return null;
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(evidence.data)) return null;

    const image = Buffer.from(evidence.data, 'base64');
    const validSignature = evidence.mediaType === 'image/jpeg'
      ? image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff
      : image.length >= 8 && image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const dimensions = readImageDimensions(image, evidence.mediaType);
    if (!validSignature || image.length === 0 || image.length > MAX_IMAGE_BYTES || !dimensions) {
      image.fill(0);
      return null;
    }

    let worker: LocalOcrWorker | undefined;
    let timedOut = false;
    let termination: Promise<void> | undefined;
    const terminateWorker = (): Promise<void> => {
      if (!worker) return Promise.resolve();
      if (!termination) {
        const activeWorker = worker;
        termination = (async () => {
          try { await activeWorker.terminate(); } catch { /* best-effort worker shutdown */ }
        })();
      }
      return termination;
    };
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const operation = (async () => {
        worker = await createWorkerForRequest();
        if (timedOut) {
          await terminateWorker();
          throw new Error('OCR timeout');
        }
        await worker.setParameters?.({ tessedit_char_whitelist: MRZ_WHITELIST });
        if (timedOut) {
          await terminateWorker();
          throw new Error('OCR timeout');
        }
        const top = Math.floor(dimensions.height * 0.6);
        return worker.recognize(image, {
          rectangle: { left: 0, top, width: dimensions.width, height: dimensions.height - top },
        }, { text: true });
      })();
      const result = await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            timedOut = true;
            void terminateWorker();
            reject(new Error('OCR timeout'));
          }, timeoutMs);
        }),
      ]);
      const text = result?.data?.text;
      if (typeof text !== 'string' || text.length === 0 || text.length > MAX_OCR_TEXT_LENGTH) return null;
      const lines = text.replace(/\r/g, '').split('\n').map(line => line.replace(/\s/g, '').toUpperCase()).filter(Boolean);
      if (lines.length !== 2 || lines.some(line => line.length !== 44 || !/^[A-Z0-9<]+$/.test(line))) return null;
      return lines.join('\n');
    } catch {
      return null;
    } finally {
      if (timeout) clearTimeout(timeout);
      image.fill(0);
      await terminateWorker();
    }
  };
}

/** Ready-to-inject local passport MRZ stage: Tesseract OCR followed by ICAO TD3 checks. */
export function createLocalTesseractTd3PassportStage(runtimeAssets: LocalOcrRuntimeAssets) {
  return createTd3MrzValidationStage(createLocalTesseractMrzExtractor(undefined, { runtimeAssets }));
}


/**
 * Builds a complete four-stage pipeline using local passport MRZ processing.
 * The caller must provide independently qualified authenticity, face-match and
 * liveness stages; this helper does not manufacture or simulate those checks.
 */
export function createLocalTesseractTd3PassportStages(
  additionalStages: readonly NativeVerificationStage[],
  runtimeAssets: LocalOcrRuntimeAssets,
): readonly NativeVerificationStage[] {
  const expected = ['document_authenticity', 'face_match', 'liveness'] as const;
  if (additionalStages.length !== expected.length ||
      new Set(additionalStages.map(stage => stage.key)).size !== expected.length ||
      expected.some(key => !additionalStages.some(stage => stage.key === key))) {
    throw new TypeError('Three distinct document-authenticity, face-match and liveness stages are required.');
  }
  return [createLocalTesseractTd3PassportStage(runtimeAssets), ...additionalStages];
}
