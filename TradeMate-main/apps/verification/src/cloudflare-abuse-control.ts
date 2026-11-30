import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DistributedAbuseControl, DistributedConcurrencyLease } from './distributed-abuse-control.js';

export interface CloudflareAbuseControlOptions {
  endpoint: string;
  hmacSecret: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}
interface RateResponse { allowed: boolean; retryAfterSeconds: number }
interface LeaseResponse { leaseId: string | null }

function b64url(value: Buffer): string { return value.toString('base64url'); }
async function readBoundedResponseBody(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) throw new Error('Shared abuse-control response was empty.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        value.fill(0);
        await reader.cancel().catch(() => undefined);
        throw new Error('Shared abuse-control response exceeded its limit.');
      }
      chunks.push(value);
    }
  } catch (error) {
    chunks.forEach(chunk => chunk.fill(0));
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Shared abuse-control response was invalid.');
  } finally {
    bytes.fill(0);
    chunks.forEach(chunk => chunk.fill(0));
  }
}
function sign(secret: string, timestamp: string, nonce: string, path: string, body: string): string {
  const digest = createHash('sha256').update(body).digest('hex');
  return b64url(createHmac('sha256', secret).update(`${timestamp}\n${nonce}\n${path}\n${digest}`).digest());
}

/** Node-side client for the Cloudflare Durable Object shared quota/lease service. */
export class CloudflareDistributedAbuseControl implements DistributedAbuseControl {
  private readonly endpoint: URL;
  private readonly secret: string;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: CloudflareAbuseControlOptions) {
    let endpoint: URL;
    try { endpoint = new URL(options.endpoint); } catch { throw new TypeError('A valid Cloudflare abuse-control endpoint is required.'); }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash ||
        typeof options.hmacSecret !== 'string' || options.hmacSecret.length < 32 || options.hmacSecret.length > 512) {
      throw new TypeError('Cloudflare abuse control requires an HTTPS origin and a 32-512 character HMAC secret.');
    }
    this.endpoint = new URL(endpoint.origin);
    this.secret = options.hmacSecret;
    this.fetcher = options.fetcher ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 3_000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 250 || this.timeoutMs > 10_000) {
      throw new TypeError('Cloudflare abuse-control timeout must be between 250 and 10000 milliseconds.');
    }
  }

  private async call<T>(path: string, payload: unknown): Promise<T> {
    const body = JSON.stringify(payload);
    const timestamp = String(Date.now());
    const nonce = randomUUID();
    const signature = sign(this.secret, timestamp, nonce, path, body);
    let response: Response;
    try {
      response = await this.fetcher(new URL(path, this.endpoint), {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        headers: {
          'content-type': 'application/json',
          'x-metadusk-timestamp': timestamp,
          'x-metadusk-nonce': nonce,
          'x-metadusk-signature': signature,
        },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new Error('Shared abuse-control service unavailable.');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('Shared abuse-control service rejected the operation.');
    }
    const text = await readBoundedResponseBody(response, 1024);
    try { return JSON.parse(text) as T; } catch { throw new Error('Shared abuse-control response was invalid.'); }
  }

  async consumeRequest(tenantId: string, productId: string): Promise<RateResponse> {
    if (!tenantId || tenantId.length > 256 || !/^[a-z][a-z0-9-]{1,63}$/.test(productId)) {
      throw new Error('Invalid shared abuse-control key.');
    }
    const result = await this.call<RateResponse>('/v1/consume', { tenantId, productId });
    if (!result || typeof result.allowed !== 'boolean' || !Number.isSafeInteger(result.retryAfterSeconds) ||
        result.retryAfterSeconds < 0 || result.retryAfterSeconds > 60) throw new Error('Invalid shared rate decision.');
    return result;
  }

  async acquireExecution(tenantId: string, productId: string): Promise<DistributedConcurrencyLease | undefined> {
    if (!tenantId || tenantId.length > 256 || !/^[a-z][a-z0-9-]{1,63}$/.test(productId)) {
      throw new Error('Invalid shared abuse-control key.');
    }
    const result = await this.call<LeaseResponse>('/v1/acquire', { tenantId, productId });
    if (!result || (result.leaseId !== null && (typeof result.leaseId !== 'string' || !/^[0-9a-f-]{36}$/i.test(result.leaseId)))) {
      throw new Error('Invalid shared concurrency lease.');
    }
    if (!result.leaseId) return undefined;
    let released = false;
    return {
      release: async () => {
        if (released) return;
        await this.call('/v1/release', { leaseId: result.leaseId });
        released = true;
      },
    };
  }
}

/** Read configuration without ever logging or interpolating the secret. */
export function createCloudflareDistributedAbuseControlFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): CloudflareDistributedAbuseControl | undefined {
  const endpoint = env.METADUSK_CF_ABUSE_CONTROL_URL;
  const hmacSecret = env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET;
  if (!endpoint && !hmacSecret) return undefined;
  if (!endpoint || !hmacSecret) throw new Error('Cloudflare shared abuse-control configuration is incomplete.');
  return new CloudflareDistributedAbuseControl({ endpoint, hmacSecret });
}
