import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { VerificationEvidence } from './contracts.js';
import { OperationAbortedError } from './operation-timeout.js';

const MAX_PARSER_INPUT_BYTES = 14 * 1024 * 1024;
const MAX_PARSER_OUTPUT_BYTES = 8;
const PARSER_TIMEOUT_MS = 3_000;
const MAX_ACTIVE_PARSER_PROCESSES = 2;
let activeParserProcesses = 0;

export class EvidenceParserUnavailableError extends Error {
  constructor() {
    super('The evidence validation service is temporarily unavailable.');
    this.name = 'EvidenceParserUnavailableError';
  }
}

/**
 * Run structural evidence checks in a disposable OS process. Only media type
 * and base64 evidence bytes cross IPC; subject, consent and tenant context do not.
 * This is process isolation and a hard deadline, not a complete OS sandbox:
 * deployment cgroups must still constrain CPU, RSS and native allocations.
 */
export function validateEvidenceInIsolatedProcess(
  evidence: readonly VerificationEvidence[],
  signal?: AbortSignal,
  timeoutMs = PARSER_TIMEOUT_MS,
): Promise<boolean> {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > PARSER_TIMEOUT_MS) {
    return Promise.reject(new RangeError('Evidence parser timeout must be between 1 and 3000 milliseconds.'));
  }
  if (signal?.aborted) return Promise.reject(new OperationAbortedError());
  if (activeParserProcesses >= MAX_ACTIVE_PARSER_PROCESSES) {
    return Promise.reject(new EvidenceParserUnavailableError());
  }
  const payload = Buffer.from(JSON.stringify(evidence.map(({ mediaType, data }) => ({ mediaType, data }))), 'utf8');
  if (payload.length > MAX_PARSER_INPUT_BYTES) {
    payload.fill(0);
    return Promise.resolve(false);
  }

  activeParserProcesses += 1;
  const childPath = fileURLToPath(new URL('./evidence-validation-child.js', import.meta.url));
  return new Promise<boolean>((resolve, reject) => {
    let settled = false;
    let slotReleased = false;
    let output = Buffer.alloc(0);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(process.execPath, ['--max-old-space-size=128', childPath], {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
      });
    } catch {
      payload.fill(0);
      activeParserProcesses -= 1;
      reject(new EvidenceParserUnavailableError());
      return;
    }

    // A rejected request must not free capacity while its killed OS process is
    // still alive. Release only on close (or a spawn failure with no PID).
    const releaseSlot = (): void => {
      if (slotReleased) return;
      slotReleased = true;
      activeParserProcesses -= 1;
    };
    const finish = (error?: Error, valid?: boolean): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      payload.fill(0);
      output.fill(0);
      if (error) reject(error);
      else resolve(valid === true);
    };
    const kill = (): void => {
      try { child.kill('SIGKILL'); } catch { /* best-effort child termination */ }
    };
    const onAbort = (): void => {
      kill();
      finish(new OperationAbortedError());
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      if (settled) {
        chunk.fill(0);
        return;
      }
      if (output.length + chunk.length > MAX_PARSER_OUTPUT_BYTES) {
        kill();
        finish(new EvidenceParserUnavailableError());
        return;
      }
      output = Buffer.concat([output, chunk]);
    });
    child.once('error', () => {
      finish(new EvidenceParserUnavailableError());
      if (child.pid === undefined) releaseSlot();
    });
    child.once('close', (code: number | null) => {
      if (!settled) {
        const result = output.toString('ascii');
        if (code !== 0 || (result !== '1' && result !== '0')) {
          finish(new EvidenceParserUnavailableError());
        } else {
          finish(undefined, result === '1');
        }
      }
      releaseSlot();
    });
    child.stdin?.once('error', () => {
      kill();
      finish(new EvidenceParserUnavailableError());
    });

    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    timer = setTimeout(() => {
      kill();
      finish(new EvidenceParserUnavailableError());
    }, timeoutMs);
    child.stdin?.end(payload, () => payload.fill(0));
  });
}
