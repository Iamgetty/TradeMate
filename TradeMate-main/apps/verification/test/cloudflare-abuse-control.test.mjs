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
