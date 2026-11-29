import { createWorker } from 'tesseract.js';
import type { CreateVerificationRequest } from './contracts.js';
import { createTd3MrzValidationStage, type MrzTextExtractor } from './native-mrz-stage.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_OCR_TEXT_LENGTH = 256;
const OCR_TIMEOUT_MS = 10_000;
const MRZ_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';

/** Narrow worker contract permits deterministic tests without loading WASM or language data. */
export interface LocalOcrWorker {
  recognize(image: Buffer, options?: Record<string, unknown>, output?: { text: boolean }): Promise<{ data: { text?: string } }>;
  terminate(): Promise<unknown>;
}

export type LocalOcrWorkerFactory = () => Promise<LocalOcrWorker>;

/**
 * Creates a per-request, local Tesseract.js MRZ extractor.
 * Evidence is passed as an in-memory Buffer; no evidence path or logger is configured.
 * Tesseract's language/core assets are runtime dependencies and must be pinned/controlled
 * by the deployment supply chain. cacheMethod=none disables traineddata disk caching.
 */
export function createLocalTesseractMrzExtractor(
  createWorkerForRequest: LocalOcrWorkerFactory = async () => createWorker('eng', 1, {
    cacheMethod: 'none',
    logger: () => undefined,
    errorHandler: () => undefined,
  }) as unknown as LocalOcrWorker,
): MrzTextExtractor {
  return async (request: CreateVerificationRequest): Promise<string | null> => {
    const evidence = request.evidence.find(item => item.type === 'government_id_front');
    if (!evidence || (evidence.mediaType !== 'image/jpeg' && evidence.mediaType !== 'image/png') ||
        typeof evidence.data !== 'string' || evidence.data.length === 0) return null;

    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(evidence.data)) return null;
    const image = Buffer.from(evidence.data, 'base64');
    const validSignature = evidence.mediaType === 'image/jpeg'
      ? image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff
      : image.length >= 8 && image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (!validSignature || image.length === 0 || image.length > MAX_IMAGE_BYTES) {
      image.fill(0);
      return null;
    }

    let worker: LocalOcrWorker | undefined;
    try {
      worker = await createWorkerForRequest();
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        worker.recognize(image, {}, { text: true }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('OCR timeout')), OCR_TIMEOUT_MS);
        }),
      ]).finally(() => { if (timeout) clearTimeout(timeout); });
      const text = result?.data?.text;
      if (typeof text !== 'string' || text.length === 0 || text.length > MAX_OCR_TEXT_LENGTH) return null;
      // Keep only the two MRZ-shaped lines; discard surrounding OCR text.
      const lines = text.replace(/\r/g, '').split('\n').map(line => line.replace(/\s/g, '').toUpperCase()).filter(Boolean);
      if (lines.length !== 2 || lines.some(line => line.length !== 44 || !/^[A-Z0-9<]+$/.test(line))) return null;
      return lines.join('\n');
    } catch {
      return null;
    } finally {
      image.fill(0);
      if (worker) {
        try { await worker.terminate(); } catch { /* best-effort worker shutdown */ }
      }
    }
  };
}


/** Ready-to-inject local passport MRZ stage: Tesseract OCR followed by ICAO TD3 checks. */
export function createLocalTesseractTd3PassportStage() {
  return createTd3MrzValidationStage(createLocalTesseractMrzExtractor());
}
