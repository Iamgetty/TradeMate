interface DurableObjectTransaction {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options?: { prefix?: string }): Promise<Map<string, T>>;
}
interface DurableObjectStorage extends DurableObjectTransaction {
  transaction<T>(callback: (txn: DurableObjectTransaction) => Promise<T>): Promise<T>;
  setAlarm(scheduledTime: number): Promise<void>;
  getAlarm(): Promise<number | null>;
}
interface DurableObjectState { storage: DurableObjectStorage }
interface DurableObjectNamespace { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } }
interface Env { ABUSE_CONTROL: DurableObjectNamespace; METADUSK_ABUSE_HMAC_SECRET: string }
interface LeaseRecord { tenantHash: string; expiresAt: number }
interface RateRecord { windowStart: number; count: number; expiresAt: number }

const WINDOW_MS = 60_000;
const LEASE_TTL_MS = 130_000;
const MAX_RATE_KEYS = 10_000;
const MAX_NONCE_KEYS = 50_000;
const GLOBAL_LIMIT = 32;
const TENANT_LIMIT = 2;
const encoder = new TextEncoder();

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function authenticate(request: Request, secret: string, body: string): Promise<boolean> {
  const timestamp = request.headers.get('x-metadusk-timestamp') ?? '';
  const nonce = request.headers.get('x-metadusk-nonce') ?? '';
  const signature = request.headers.get('x-metadusk-signature') ?? '';
  if (!/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 30_000 ||
      !/^[0-9a-f-]{36}$/i.test(nonce) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return false;
  const path = new URL(request.url).pathname;
  const bodyHash = await sha256(body);
  const signed = encoder.encode(`${timestamp}\n${nonce}\n${path}\n${bodyHash}`);
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  try {
    const decoded = decodeBase64Url(signature);
    const signatureBuffer = new ArrayBuffer(decoded.byteLength);
    new Uint8Array(signatureBuffer).set(decoded);
    decoded.fill(0);
    return await crypto.subtle.verify('HMAC', key, signatureBuffer, signed);
  } catch { return false; }
}

/** Cloudflare Worker entry point. Bind one Durable Object for a strongly consistent global quota domain. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (request.method !== 'POST' || !['/v1/consume', '/v1/acquire', '/v1/release'].includes(path)) return json({ error: 'not_found' }, 404);
    if (typeof env.METADUSK_ABUSE_HMAC_SECRET !== 'string' || env.METADUSK_ABUSE_HMAC_SECRET.length < 32 || env.METADUSK_ABUSE_HMAC_SECRET.length > 512) return json({ error: 'not_configured' }, 503);
    const declaredLength = request.headers.get('content-length');
    if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > 2048)) {\n      await request.body?.cancel().catch(() => undefined);\n      return json({ error: 'invalid_request' }, 400);\n    }
    if (!request.body) return json({ error: 'invalid_request' }, 400);
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    const clearChunks = () => chunks.forEach(chunk => chunk.fill(0));
    let bodyLength = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bodyLength += value.byteLength;
        if (bodyLength > 2048) {
          value.fill(0);
          clearChunks();
          await reader.cancel().catch(() => undefined);
          return json({ error: 'invalid_request' }, 400);
        }
        chunks.push(value);
      }
    } catch {
      clearChunks();
      return json({ error: 'invalid_request' }, 400);
    } finally {
      reader.releaseLock();
    }
    if (declaredLength !== null && Number(declaredLength) !== bodyLength) {
      clearChunks();
      return json({ error: 'invalid_request' }, 400);
    }
    if (bodyLength < 2) {
      clearChunks();
      return json({ error: 'invalid_request' }, 400);
    }
    const bytes = new Uint8Array(bodyLength);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    let body: string;
    try { body = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { return json({ error: 'invalid_request' }, 400); }
    finally { bytes.fill(0); chunks.forEach(chunk => chunk.fill(0)); }
    if (!(await authenticate(request, env.METADUSK_ABUSE_HMAC_SECRET, body))) return json({ error: 'unauthorized' }, 401);
    const id = env.ABUSE_CONTROL.idFromName('metadusk-global-abuse-control-v1');
    const forwarded = new Request(`https://durable-object.internal${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-metadusk-nonce': request.headers.get('x-metadusk-nonce') ?? '' },
      body,
    });
    return env.ABUSE_CONTROL.get(id).fetch(forwarded);
  },
};

export class MetaduskAbuseControlDurableObject {
  constructor(private readonly state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    const nonce = request.headers.get('x-metadusk-nonce') ?? '';
    if (request.method !== 'POST' || !/^\/v1\/(?:consume|acquire|release)$/.test(path) || !/^[0-9a-f-]{36}$/i.test(nonce)) return json({ error: 'invalid_request' }, 400);
    let body: Record<string, unknown>;
    try { body = await request.json() as Record<string, unknown>; } catch { return json({ error: 'invalid_request' }, 400); }
    const now = Date.now();
    const outcome = await this.state.storage.transaction(async txn => {
      const nonceKey = `nonce:${nonce}`;
      if (await txn.get(nonceKey)) return { replay: true as const };
      const nonceCount = await txn.get<number>('counter:nonces') ?? 0;
      if (nonceCount >= MAX_NONCE_KEYS) return { nonceCapacity: true as const };
      await txn.put(nonceKey, { expiresAt: now + 60_000 });
      await txn.put('counter:nonces', nonceCount + 1);
      if (path === '/v1/consume') {
        if (typeof body.tenantId !== 'string' || body.tenantId.length < 1 || body.tenantId.length > 256 ||
            typeof body.productId !== 'string' || !/^[a-z][a-z0-9-]{1,63}$/.test(body.productId)) return { invalid: true as const };
        const tenantHash = await sha256(body.tenantId);
        const key = `rate:${await sha256(tenantHash + ':' + body.productId)}`;
        const existing = await txn.get<RateRecord>(key);
        const current = existing && existing.expiresAt > now ? existing : { windowStart: now, count: 0, expiresAt: now + WINDOW_MS };
        if (!existing) {
          const rateCount = await txn.get<number>('counter:rates') ?? 0;
          if (rateCount >= MAX_RATE_KEYS) return { saturated: true as const };
          await txn.put('counter:rates', rateCount + 1);
        }
        current.count += 1;
        await txn.put(key, current);
        return { allowed: current.count <= 60, retryAfterSeconds: Math.max(1, Math.ceil((current.expiresAt - now) / 1000)) };
      }
      if (path === '/v1/acquire') {
        if (typeof body.tenantId !== 'string' || body.tenantId.length < 1 || body.tenantId.length > 256 ||
            typeof body.productId !== 'string' || !/^[a-z][a-z0-9-]{1,63}$/.test(body.productId)) return { invalid: true as const };
        const tenantHash = await sha256(body.tenantId);
        const globalKey = 'counter:global';
        const tenantKey = `counter:tenant:${tenantHash}`;
        const globalCount = await txn.get<number>(globalKey) ?? 0;
        const tenantCount = await txn.get<number>(tenantKey) ?? 0;
        if (globalCount >= GLOBAL_LIMIT || tenantCount >= TENANT_LIMIT) return { leaseId: null };
        const leaseId = crypto.randomUUID();
        await txn.put(globalKey, globalCount + 1);
        await txn.put(tenantKey, tenantCount + 1);
        await txn.put(`lease:${leaseId}`, { tenantHash, expiresAt: now + LEASE_TTL_MS } satisfies LeaseRecord);
        return { leaseId };
      }
      if (path === '/v1/release') {
        if (typeof body.leaseId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.leaseId)) return { invalid: true as const };
        const key = `lease:${body.leaseId}`;
        const lease = await txn.get<LeaseRecord>(key);
        if (!lease) return { released: true };
        await txn.delete(key);
        const globalCount = Math.max(0, (await txn.get<number>('counter:global') ?? 0) - 1);
        const tenantKey = `counter:tenant:${lease.tenantHash}`;
        const tenantCount = Math.max(0, (await txn.get<number>(tenantKey) ?? 0) - 1);
        await txn.put('counter:global', globalCount);
        if (tenantCount === 0) await txn.delete(tenantKey); else await txn.put(tenantKey, tenantCount);
        return { released: true };
      }
      return { invalid: true as const };
    });
    if ('replay' in outcome) return json({ error: 'replay' }, 409);
    await this.scheduleSweepAlarm();
    if ('invalid' in outcome) return json({ error: 'invalid_request' }, 400);
    if ('saturated' in outcome || 'nonceCapacity' in outcome) return json({ error: 'capacity_exhausted' }, 503);
    return json(outcome);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    await this.state.storage.transaction(async txn => {
      const leases = await txn.list<LeaseRecord>({ prefix: 'lease:' });
      for (const [key, lease] of leases) {
        if (lease.expiresAt > now) continue;
        await txn.delete(key);
        const globalCount = Math.max(0, (await txn.get<number>('counter:global') ?? 0) - 1);
        const tenantKey = `counter:tenant:${lease.tenantHash}`;
        const tenantCount = Math.max(0, (await txn.get<number>(tenantKey) ?? 0) - 1);
        await txn.put('counter:global', globalCount);
        if (tenantCount === 0) await txn.delete(tenantKey); else await txn.put(tenantKey, tenantCount);
      }
      const rates = await txn.list<RateRecord>({ prefix: 'rate:' });
      let removedRates = 0;
      for (const [key, value] of rates) {
        if (value.expiresAt > now) continue;
        await txn.delete(key);
        removedRates += 1;
      }
      if (removedRates) {
        const count = await txn.get<number>('counter:rates') ?? 0;
        const remaining = Math.max(0, count - removedRates);
        if (remaining === 0) await txn.delete('counter:rates');
        else await txn.put('counter:rates', remaining);
      }
      const nonces = await txn.list<{ expiresAt: number }>({ prefix: 'nonce:' });
      let removedNonces = 0;
      for (const [key, value] of nonces) {
        if (value.expiresAt > now) continue;
        await txn.delete(key);
        removedNonces += 1;
      }
      if (removedNonces) {
        const count = await txn.get<number>('counter:nonces') ?? 0;
        const remaining = Math.max(0, count - removedNonces);
        if (remaining === 0) await txn.delete('counter:nonces');
        else await txn.put('counter:nonces', remaining);
      }
    });
    await this.scheduleNextExpiryAlarm();
  }

  /** Keep the next cleanup sweep bounded without scanning every key on every request. */
  private async scheduleSweepAlarm(): Promise<void> {
    const existing = await this.state.storage.getAlarm();
    const sweepAt = Date.now() + 60_000;
    if (existing === null || existing > sweepAt) await this.state.storage.setAlarm(sweepAt);
  }

  /** Scan expiry records only when a scheduled alarm fires, not on each request. */
  private async scheduleNextExpiryAlarm(): Promise<void> {
    const [leases, rates, nonces] = await Promise.all([
      this.state.storage.list<LeaseRecord>({ prefix: 'lease:' }),
      this.state.storage.list<RateRecord>({ prefix: 'rate:' }),
      this.state.storage.list<{ expiresAt: number }>({ prefix: 'nonce:' }),
    ]);
    let earliestExpiry = Number.POSITIVE_INFINITY;
    for (const item of leases.values()) earliestExpiry = Math.min(earliestExpiry, item.expiresAt);
    for (const item of rates.values()) earliestExpiry = Math.min(earliestExpiry, item.expiresAt);
    for (const item of nonces.values()) earliestExpiry = Math.min(earliestExpiry, item.expiresAt);
    if (Number.isFinite(earliestExpiry)) await this.state.storage.setAlarm(earliestExpiry);
  }
}
