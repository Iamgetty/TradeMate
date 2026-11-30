import { hasValidImageContainer } from './evidence-format-validation.js';

const MAX_INPUT_BYTES = 14 * 1024 * 1024;
const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
const PDF_HEADER = Buffer.from('%PDF-', 'ascii');
const chunks: Buffer[] = [];
let total = 0;
let ended = false;
let failed = false;

function finish(valid: boolean): void {
  for (const chunk of chunks) chunk.fill(0);
  chunks.length = 0;
  process.stdout.write(valid ? '1' : '0', () => process.exit(0));
}

process.stdin.on('data', (chunk: Buffer) => {
  if (failed) return;
  total += chunk.length;
  if (total > MAX_INPUT_BYTES) {
    failed = true;
    process.stdin.destroy();
    return;
  }
  chunks.push(Buffer.from(chunk));
});

process.stdin.on('end', () => {
  ended = true;
  let input: Buffer | undefined;
  let valid = false;
  try {
    input = Buffer.concat(chunks, total);
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input));
    if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 4) throw new Error('invalid');
    valid = parsed.every((item: unknown) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const evidence = item as { mediaType?: unknown; data?: unknown };
      if (typeof evidence.mediaType !== 'string' || typeof evidence.data !== 'string' ||
          evidence.data.length > Math.ceil(MAX_EVIDENCE_BYTES / 3) * 4 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(evidence.data)) return false;
      const bytes = Buffer.from(evidence.data, 'base64');
      try {
        if (bytes.length < 1 || bytes.length > MAX_EVIDENCE_BYTES) return false;
        if (evidence.mediaType === 'image/jpeg' || evidence.mediaType === 'image/png') {
          return hasValidImageContainer(bytes, evidence.mediaType);
        }
        if (evidence.mediaType === 'application/pdf') {
          return bytes.length >= PDF_HEADER.length && bytes.subarray(0, PDF_HEADER.length).equals(PDF_HEADER);
        }
        return false;
      } finally {
        bytes.fill(0);
      }
    });
  } catch {
    valid = false;
  } finally {
    input?.fill(0);
    finish(valid);
  }
});

process.stdin.on('error', () => {
  failed = true;
  process.exit(1);
});
process.stdin.on('close', () => {
  if (!ended && failed) process.exit(1);
});
