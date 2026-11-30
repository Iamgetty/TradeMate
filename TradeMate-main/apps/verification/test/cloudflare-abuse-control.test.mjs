import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudflareDistributedAbuseControl } from '../dist/cloudflare-abuse-control.js';

const secret = 'test-secret-that-is-at-least-thirty-two-characters';
const response = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('Cloudflare client enforces HTTPS, signs bounded calls and returns idempotent leases', async () => {
  const calls = [];
  const client = new CloudflareDistributedAbuseControl({
    endpoint: 'https://abuse.example.test',
    hmacSecret: secret,
    fetcher: async (url, init) => {
      calls.push({ url: url.href, init });
      if (url.pathname.endsWith('/consume')) return response({ allowed: true, retryAfterSeconds: 60 });
      if (url.pathname.endsWith('/acquire')) return response({ leaseId: '123e4567-e89b-12d3-a456-426614174000' });
      return response({ released: true });
    },
  });
  assert.deepEqual(await client.consumeRequest('tenant-a', 'kyc'), { allowed: true, retryAfterSeconds: 60 });
  const lease = await client.acquireExecution('tenant-a', 'kyc');
  await lease.release();
  await lease.release();
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.init.method === 'POST' && call.init.cache === 'no-store'));
  assert.ok(calls.every(call => call.init.headers['x-metadusk-signature']));
  assert.throws(() => new CloudflareDistributedAbuseControl({ endpoint: 'http://abuse.example.test', hmacSecret: secret }));
  assert.throws(() => new CloudflareDistributedAbuseControl({ endpoint: 'https://abuse.example.test/path', hmacSecret: secret }));
});

test('Cloudflare client fails closed on malformed decisions and transport errors', async () => {
  const malformed = new CloudflareDistributedAbuseControl({
    endpoint: 'https://abuse.example.test', hmacSecret: secret,
    fetcher: async () => response({ allowed: 'yes', retryAfterSeconds: 9999 }),
  });
  await assert.rejects(() => malformed.consumeRequest('tenant-a', 'kyc'));
  const unavailable = new CloudflareDistributedAbuseControl({
    endpoint: 'https://abuse.example.test', hmacSecret: secret,
    fetcher: async () => { throw new Error('secret must not propagate'); },
  });
  await assert.rejects(() => unavailable.consumeRequest('tenant-a', 'kyc'), /unavailable/);
});

import { MetaduskAbuseControlDurableObject } from '../dist/cloudflare-abuse-control-worker.js';

class MemoryStorage {
  values = new Map();
  alarmAt;
  listCalls = 0;
  async get(key) { return this.values.get(key); }
  async put(key, value) { this.values.set(key, structuredClone(value)); }
  async delete(key) { return this.values.delete(key); }
  async list({ prefix = '' } = {}) {
    this.listCalls += 1;
    return new Map([...this.values.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key, structuredClone(value)]));
  }
  async transaction(callback) {
    return callback({
      get: key => this.get(key),
      put: (key, value) => this.put(key, value),
      delete: key => this.delete(key),
      list: options => this.list(options),
    });
  }
  async setAlarm(value) { this.alarmAt = value; }
  async getAlarm() { return this.alarmAt ?? null; }
}
function makeDo() {
  const storage = new MemoryStorage();
  return { instance: new MetaduskAbuseControlDurableObject({ storage }), storage };
}
let nonceCounter = 0;
const callDo = (instance, path, body, nonce = `00000000-0000-4000-8000-${String(++nonceCounter).padStart(12, '0')}`) =>
  instance.fetch(new Request(`https://do.test${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-metadusk-nonce': nonce },
    body: JSON.stringify(body),
  }));

test('Durable Object enforces shared tenant rate windows and rejects replayed nonces', async () => {
  const { instance } = makeDo();
  let last;
  for (let index = 0; index < 60; index++) last = await callDo(instance, '/v1/consume', { tenantId: 'tenant-a', productId: 'kyc' });
  assert.equal(last.status, 200);
  assert.deepEqual(await last.json(), { allowed: true, retryAfterSeconds: 60 });
  const denied = await callDo(instance, '/v1/consume', { tenantId: 'tenant-a', productId: 'kyc' });
  assert.deepEqual(await denied.json(), { allowed: false, retryAfterSeconds: 60 });
  const replayNonce = '11111111-1111-4111-8111-111111111111';
  assert.equal((await callDo(instance, '/v1/consume', { tenantId: 'tenant-b', productId: 'kyc' }, replayNonce)).status, 200);
  assert.equal((await callDo(instance, '/v1/consume', { tenantId: 'tenant-b', productId: 'kyc' }, replayNonce)).status, 409);
});

test('Durable Object atomically enforces global/per-tenant leases and releases idempotently', async () => {
  const { instance } = makeDo();
  const first = await callDo(instance, '/v1/acquire', { tenantId: 'tenant-a', productId: 'kyc' });
  const second = await callDo(instance, '/v1/acquire', { tenantId: 'tenant-a', productId: 'kyc' });
  assert.ok((await first.json()).leaseId);
  assert.ok((await second.json()).leaseId);
  assert.deepEqual(await (await callDo(instance, '/v1/acquire', { tenantId: 'tenant-a', productId: 'kyc' })).json(), { leaseId: null });
  const third = await callDo(instance, '/v1/acquire', { tenantId: 'tenant-b', productId: 'kyc' });
  const leaseId = (await third.json()).leaseId;
  assert.ok(leaseId);
  assert.deepEqual(await (await callDo(instance, '/v1/release', { leaseId })).json(), { released: true });
  assert.deepEqual(await (await callDo(instance, '/v1/release', { leaseId })).json(), { released: true });
});

test('failed lease release remains retryable until the backend confirms it', async () => {
  let releaseCalls = 0;
  const client = new CloudflareDistributedAbuseControl({
    endpoint: 'https://abuse.example.test', hmacSecret: secret,
    fetcher: async url => {
      if (url.pathname.endsWith('/acquire')) return response({ leaseId: '123e4567-e89b-12d3-a456-426614174000' });
      releaseCalls += 1;
      return releaseCalls === 1 ? response({ error: 'temporarily unavailable' }, 503) : response({ released: true });
    },
  });
  const lease = await client.acquireExecution('tenant-a', 'kyc');
  await assert.rejects(() => lease.release());
  await lease.release();
  await lease.release();
  assert.equal(releaseCalls, 2);
});

import { createHash, createHmac } from 'node:crypto';
import worker from '../dist/cloudflare-abuse-control-worker.js';

test('Cloudflare Worker authenticates signed requests before forwarding to the Durable Object', async () => {
  const calls = [];
  const env = {
    METADUSK_ABUSE_HMAC_SECRET: secret,
    ABUSE_CONTROL: {
      idFromName: name => name,
      get: id => ({
        fetch: async request => {
          calls.push({ id, path: new URL(request.url).pathname, body: await request.json() });
          return response({ allowed: true, retryAfterSeconds: 60 });
        },
      }),
    },
  };
  const path = '/v1/consume';
  const body = JSON.stringify({ tenantId: 'tenant-a', productId: 'kyc' });
  const timestamp = String(Date.now());
  const nonce = '22222222-2222-4222-8222-222222222222';
  const digest = createHash('sha256').update(body).digest('hex');
  const signature = createHmac('sha256', secret).update(`${timestamp}\n${nonce}\n${path}\n${digest}`).digest('base64url');
  const request = new Request(`https://worker.example.test${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-metadusk-timestamp': timestamp,
      'x-metadusk-nonce': nonce,
      'x-metadusk-signature': signature,
    },
    body,
  });
  const accepted = await worker.fetch(request, env);
  assert.equal(accepted.status, 200);
  assert.deepEqual(calls, [{ id: 'metadusk-global-abuse-control-v1', path, body: { tenantId: 'tenant-a', productId: 'kyc' } }]);

  const invalid = new Request(`https://worker.example.test${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-metadusk-timestamp': timestamp,
      'x-metadusk-nonce': '33333333-3333-4333-8333-333333333333',
      'x-metadusk-signature': 'A'.repeat(43),
    },
    body,
  });
  assert.equal((await worker.fetch(invalid, env)).status, 401);
  assert.equal(calls.length, 1);
});

test('Cloudflare Worker rejects malformed, mismatched and oversized bodies before forwarding', async () => {
  const env = {
    METADUSK_ABUSE_HMAC_SECRET: secret,
    ABUSE_CONTROL: { idFromName: () => 'x', get: () => ({ fetch: async () => response({ allowed: true }) }) },
  };
  const malformedLength = new Request('https://worker.example.test/v1/consume', {
    method: 'POST', headers: { 'content-length': '2x' }, body: '{}',
  });
  assert.equal((await worker.fetch(malformedLength, env)).status, 400);

  const mismatchedLength = new Request('https://worker.example.test/v1/consume', {
    method: 'POST', headers: { 'content-length': '3' }, body: '{}',
  });
  assert.equal((await worker.fetch(mismatchedLength, env)).status, 400);

  const oversizedDeclared = new Request('https://worker.example.test/v1/consume', {
    method: 'POST', headers: { 'content-length': '2049' }, body: '{}',
  });
  assert.equal((await worker.fetch(oversizedDeclared, env)).status, 400);

  let declaredBodyCancelled = false;
  const oversizedDeclaredStream = new Request('https://worker.example.test/v1/consume', {
    method: 'POST',
    headers: { 'content-length': '2049' },
    body: new ReadableStream({
      cancel() { declaredBodyCancelled = true; },
    }),
    duplex: 'half',
  });
  assert.equal((await worker.fetch(oversizedDeclaredStream, env)).status, 400);
  assert.equal(declaredBodyCancelled, true);

  const oversizedStream = new Request('https://worker.example.test/v1/consume', {
    method: 'POST', body: 'x'.repeat(2049),
  });
  assert.equal((await worker.fetch(oversizedStream, env)).status, 400);
});

test('Cloudflare Worker fails closed when the HMAC secret is missing or weak', async () => {
  const responseValue = await worker.fetch(new Request('https://worker.example.test/v1/consume', {
    method: 'POST', headers: { 'content-length': '2' }, body: '{}',
  }), { METADUSK_ABUSE_HMAC_SECRET: 'weak', ABUSE_CONTROL: { idFromName: () => 'x', get: () => ({ fetch: async () => response({}) }) } });
  assert.equal(responseValue.status, 503);
});


test('Durable Object bounds replay records and avoids storage scans on each request', async () => {
  const { instance, storage } = makeDo();
  storage.values.set('counter:nonces', 50_000);
  const blocked = await callDo(instance, '/v1/acquire', { tenantId: 'tenant-a', productId: 'kyc' });
  assert.equal(blocked.status, 503);
  assert.equal(storage.values.has('nonce:00000000-0000-4000-8000-000000000001'), false);
  assert.equal(storage.listCalls, 0);
  assert.ok(storage.alarmAt > Date.now());
});

test('Durable Object alarm removes expired replay records and reconciles the nonce counter', async () => {
  const { instance, storage } = makeDo();
  storage.values.set('nonce:44444444-4444-4444-8444-444444444444', { expiresAt: 0 });
  storage.values.set('counter:nonces', 1);
  storage.values.set('rate:expired-key', { windowStart: 0, count: 60, expiresAt: 0 });
  storage.values.set('counter:rates', 1);
  await instance.alarm();
  assert.equal(storage.values.has('nonce:44444444-4444-4444-8444-444444444444'), false);
  assert.equal(storage.values.has('counter:nonces'), false);
  assert.equal(storage.values.has('rate:expired-key'), false);
  assert.equal(storage.values.has('counter:rates'), false);
});


test('Cloudflare client caps response-body bytes and rejects malformed UTF-8', async () => {
  const oversized = new CloudflareDistributedAbuseControl({
    endpoint: 'https://abuse.example.test', hmacSecret: secret,
    fetcher: async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(1025));
        controller.close();
      },
    })),
  });
  await assert.rejects(() => oversized.consumeRequest('tenant-a', 'kyc'), /exceeded its limit/);

  const malformed = new CloudflareDistributedAbuseControl({
    endpoint: 'https://abuse.example.test', hmacSecret: secret,
    fetcher: async () => new Response(Uint8Array.of(0xff)),
  });
  await assert.rejects(() => malformed.consumeRequest('tenant-a', 'kyc'), /invalid/);
});


test('Durable Object caps rate-key cardinality without scanning the keyspace per new tenant', async () => {
  const { instance, storage } = makeDo();
  storage.values.set('counter:rates', 10_000);
  const blocked = await callDo(instance, '/v1/consume', { tenantId: 'new-tenant', productId: 'kyc' });
  assert.equal(blocked.status, 503);
  assert.equal(storage.listCalls, 0);
  assert.equal(storage.values.get('counter:rates'), 10_000);
});
