export class OperationTimeoutError extends Error {
  constructor() {
    super('The operation exceeded its permitted execution time.');
    this.name = 'OperationTimeoutError';
  }
}

/**
 * Bound an asynchronous operation and abort its cooperative work on expiry.
 * If an implementation ignores cancellation and resolves late, onLateResult
 * is invoked so adapter-owned output can still be scrubbed.
 */
export async function runWithTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  onLateResult?: (value: T) => void,
): Promise<T> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RangeError('timeoutMs must be an integer from 1 to 120000.');
  }
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const operationPromise = Promise.resolve()
    .then(() => operation(controller.signal))
    .then((value) => {
      if (timedOut) {
        try { onLateResult?.(value); } catch { /* best effort */ }
      }
      return value;
    });
  const timeoutPromise = new Promise<T>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new OperationTimeoutError());
    }, timeoutMs);
  });
  try {
    return await Promise.race([operationPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
