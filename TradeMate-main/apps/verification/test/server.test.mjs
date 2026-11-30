import test from 'node:test';
import assert from 'node:assert/strict';
import { createVerificationServer } from '../dist/server.js';
import { OidcTokenValidationError } from '../dist/oidc-token-validation.js';

async function withServer(fn) {
  const server = createVerificationServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
  try { await fn(`http://127.0.0.1:${address.port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test('liveness and readiness endpoints respond independently', async () => {
  await withServer(async (base) => {
    const live = await fetch(`${base}/health/live`);
    assert.equal(live.status, 200);
    assert.equal((await live.json()).status, 'ok');
    const ready = await fetch(`${base}/health/ready`);
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).checks.productCatalogue, 'ok');
  });
});


function approvedRuntime(overrides = {}) {
  const coverage = {
    countryCode: 'NG', productId: 'kyc', status: 'live',
    supportedSubjectTypes: ['person'], assuranceLevels: ['standard'],
    approvedAdapterKeys: ['mock-ng-id'], policyVersion: 'ng-kyc-1',
    effectiveFrom: '2026-01-01T00:00:00.000Z', reviewedAt: '2026-11-30T00:00:00.000Z',
    approvals: { legal: true, providerContract: true, security: true, operations: true, privacyAndTransfer: true },
  };
  const adapter = {
    key: 'mock-ng-id', adapterKey: 'mock-ng-id',
    capabilities: { countryCodes: ['NG'], verificationKinds: ['government_id'] },
    countryCodes: ['NG'], productIds: ['kyc'], assuranceLevels: ['standard'], status: 'enabled',
    validateEvidence: async () => {},
    verify: async () => ({
      check: 'government_id', outcome: 'verified', reasonCodes: ['DOCUMENT_VALID'],
      checkedAt: '2026-11-30T00:00:00.000Z', source: { provider: 'mock-ng-id' },
    }),
  };
  return {
    oidcValidator: { validate: async () => { throw new OidcTokenValidationError(); } },
    coverageRegistry: { version: 'test-v1', entries: [coverage] },
    providerAdapters: [adapter],
    ...overrides,
  };
}

test('verification readiness requires a currently effective approved route and compatible enabled adapter', async () => {
  const cases = [
    { name: 'fully approved route', runtime: approvedRuntime(), expected: 200 },
    { name: 'future effective date', runtime: approvedRuntime({ coverageRegistry: { version: 'test-v1', entries: [{ ...approvedRuntime().coverageRegistry.entries[0], effectiveFrom: '2099-01-01T00:00:00.000Z' }] } }), expected: 503 },
    { name: 'missing adapter', runtime: approvedRuntime({ providerAdapters: [] }), expected: 503 },
    { name: 'adapter assurance mismatch', runtime: approvedRuntime({ providerAdapters: [{ ...approvedRuntime().providerAdapters[0], assuranceLevels: ['enhanced'] }] }), expected: 503 },
    { name: 'adapter capability mismatch', runtime: approvedRuntime({ providerAdapters: [{ ...approvedRuntime().providerAdapters[0], capabilities: { countryCodes: ['GH'], verificationKinds: ['government_id'] } }] }), expected: 503 },
    { name: 'adapter capability kind mismatch', runtime: approvedRuntime({ providerAdapters: [{ ...approvedRuntime().providerAdapters[0], capabilities: { countryCodes: ['NG'], verificationKinds: ['business_registry'] } }] }), expected: 503 },
    { name: 'missing legal approval', runtime: approvedRuntime({ coverageRegistry: { version: 'test-v1', entries: [{ ...approvedRuntime().coverageRegistry.entries[0], approvals: { ...approvedRuntime().coverageRegistry.entries[0].approvals, legal: false } }] } }), expectedError: true },
  ];
  for (const item of cases) {
    if (item.expectedError) {
      assert.throws(() => createVerificationServer(item.runtime), /Live coverage requires every approval gate/);
      continue;
    }
    const server = createVerificationServer(item.runtime);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/health/verification-ready`);
      assert.equal(response.status, item.expected, item.name);
      const body = await response.json();
      assert.equal(body.checks.approvedLiveRoutes, item.expected === 200 ? 1 : 0, item.name);
    } finally {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }
});

test('product catalogue exposes independently selectable products', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/products`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(body.products.some((product) => product.id === 'kyc'));
    assert.ok(body.products.some((product) => product.id === 'kyb'));
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });
});

test('product version endpoint returns only the selected product releases', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/products/kyc/versions`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.product, 'kyc');
    assert.deepEqual(body.versions.map((release) => release.version), ['1.0.0']);
  });
});

test('unknown products and routes return structured 404 responses', async () => {
  await withServer(async (base) => {
    const product = await fetch(`${base}/v1/products/not-a-product/versions`);
    assert.equal(product.status, 404);
    assert.equal((await product.json()).error.code, 'product_not_found');
    assert.equal((await fetch(`${base}/v1/unknown`)).status, 404);
  });
});

test('rejects malformed UTF-8 request bodies instead of parsing replacement characters', async () => {
  const identity = {
    issuer: 'https://issuer.example.test', subject: 'service-account',
    expiresAt: Math.floor(Date.now() / 1000) + 300, tenantId: 'tenant-a',
    productIds: ['kyc'], scopes: ['verification:create'],
  };
  const server = createVerificationServer(approvedRuntime({
    oidcValidator: { validate: async () => identity },
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/products/kyc/verifications`, {
      method: 'POST',
      headers: { authorization: `Bearer ${'a'.repeat(40)}`, 'content-type': 'application/json' },
      body: Buffer.from([0x7b, 0x22, 0x78, 0x22, 0x3a, 0xff, 0x7d]),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid_request');
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('unsupported methods are rejected', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/products`, { method: 'PATCH' });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, HEAD');
  });
});

test('administration mutations remain disabled and verification requires an explicit stateless runtime', async () => {
  await withServer(async (base) => {
    const requests = [
      ['/v1/platform/tenants', 'POST'],
      ['/v1/tenants/tenant_123/api-keys', 'POST'],
      ['/v1/tenants/tenant_123/api-keys/key_123', 'DELETE'],
    ];
    const verification = await fetch(`${base}/v1/products/kyc/verifications`, { method: 'POST' });
    assert.equal(verification.status, 503);
    for (const [path, method] of requests) {
      const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'DELETE' ? undefined : '{}' });
      assert.equal(response.status, 405, `${method} ${path} must remain disabled`);
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
    }
  });
});

test('server factory does not expose persistence-backed administration routes', async () => {
  const unexpectedRuntime = {
    persistence: { withTransaction: async () => { throw new Error('persistence must never be called'); } },
    coverageRegistry: { version: 'test', entries: [] },
    providerAdapters: [],
    oidcValidator: { validate: async () => { throw new Error('authentication runtime must not be called'); } },
    platformAdminGrants: []
  };
  const server = createVerificationServer(unexpectedRuntime);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
  try {
    const base = `http://127.0.0.1:${address.port}`;
    const response = await fetch(`${base}/v1/platform/tenants`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}'
    });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, HEAD');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('HEAD requests return GET-equivalent headers without a response body', async () => {
  await withServer(async (base) => {
    const get = await fetch(`${base}/v1/products`);
    const head = await fetch(`${base}/v1/products`, { method: 'HEAD' });
    assert.equal(head.status, get.status);
    assert.equal(head.headers.get('content-type'), get.headers.get('content-type'));
    assert.equal(head.headers.get('content-length'), get.headers.get('content-length'));
    assert.equal(await head.text(), '');
  });
});

test('HEAD requests are bodyless across all public routes and error responses', async () => {
  await withServer(async (base) => {
    for (const route of ['/health/live', '/health/ready', '/health/verification-ready', '/v1/products', '/v1/products/kyc/versions', '/v1/products/not-a-product/versions', '/not-found']) {
      const get = await fetch(`${base}${route}`);
      const head = await fetch(`${base}${route}`, { method: 'HEAD' });
      assert.equal(head.status, get.status, `status mismatch for ${route}`);
      assert.equal(head.headers.get('content-type'), get.headers.get('content-type'), `content-type mismatch for ${route}`);
      assert.equal(head.headers.get('content-length'), get.headers.get('content-length'), `content-length mismatch for ${route}`);
      assert.equal(await head.text(), '', `HEAD response included a body for ${route}`);
    }
  });
});


test('production can start without a runtime and ignores legacy partial Cloudflare configuration', () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    endpoint: process.env.METADUSK_CF_ABUSE_CONTROL_URL,
    secret: process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET,
  };
  process.env.NODE_ENV = 'production';
  delete process.env.METADUSK_CF_ABUSE_CONTROL_URL;
  delete process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET;
  try {
    assert.doesNotThrow(() => createVerificationServer());
    process.env.METADUSK_CF_ABUSE_CONTROL_URL = 'https://abuse.example.test';
    assert.doesNotThrow(() => createVerificationServer({
      oidcValidator: { validate: async () => { throw new Error('not used'); } },
      coverageRegistry: { version: 'test', entries: [] },
      providerAdapters: [],
    }));
  } finally {
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.endpoint === undefined) delete process.env.METADUSK_CF_ABUSE_CONTROL_URL;
    else process.env.METADUSK_CF_ABUSE_CONTROL_URL = previous.endpoint;
    if (previous.secret === undefined) delete process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET;
    else process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET = previous.secret;
  }
});


test('distributed abuse controls are never auto-enabled from legacy Cloudflare environment secrets', async () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    endpoint: process.env.METADUSK_CF_ABUSE_CONTROL_URL,
    secret: process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET,
    fetch: globalThis.fetch,
  };
  const calls = [];
  process.env.NODE_ENV = 'production';
  process.env.METADUSK_CF_ABUSE_CONTROL_URL = 'https://legacy-abuse.example.test';
  process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET = 'test-secret-that-is-at-least-thirty-two-characters';
  globalThis.fetch = async (...args) => {
    if (new URL(args[0]).hostname === 'legacy-abuse.example.test') {
      calls.push(args[0]);
      return Response.json({ allowed: true, retryAfterSeconds: 60 });
    }
    return previous.fetch(...args);
  };
  let server;
  try {
    server = createVerificationServer({
      abuseControlMode: 'distributed',
      oidcValidator: { validate: async () => ({
        issuer: 'https://issuer.example.test', subject: 'service-account',
        expiresAt: Math.floor(Date.now() / 1000) + 300, tenantId: 'tenant-a',
        productIds: ['kyc'], scopes: ['verification:create'],
      }) },
      coverageRegistry: { version: 'test', entries: [] },
      providerAdapters: [],
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/products/kyc/verifications`, {
      method: 'POST',
      headers: { authorization: `Bearer ${'a'.repeat(40)}`, 'content-type': 'text/plain' },
      body: 'ignored',
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'verification_disabled_by_no_persistence_policy');
    assert.deepEqual(calls, [], 'legacy Cloudflare endpoint must not be contacted or auto-enabled');
  } finally {
    if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    globalThis.fetch = previous.fetch;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.endpoint === undefined) delete process.env.METADUSK_CF_ABUSE_CONTROL_URL;
    else process.env.METADUSK_CF_ABUSE_CONTROL_URL = previous.endpoint;
    if (previous.secret === undefined) delete process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET;
    else process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET = previous.secret;
  }
});

test('production verification remains disabled under strict no-persistence policy', async () => {
  const previous = {
    nodeEnv: process.env.NODE_ENV,
    endpoint: process.env.METADUSK_CF_ABUSE_CONTROL_URL,
    secret: process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET,
    mode: process.env.METADUSK_ABUSE_CONTROL_MODE,
  };
  process.env.NODE_ENV = 'production';
  delete process.env.METADUSK_CF_ABUSE_CONTROL_URL;
  delete process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET;
  process.env.METADUSK_ABUSE_CONTROL_MODE = 'process-local-single-instance';
  const runtime = {
    abuseControlMode: 'process-local-single-instance',
    oidcValidator: { validate: async () => ({
      issuer: 'https://issuer.example.test', subject: 'service-account',
      expiresAt: Math.floor(Date.now() / 1000) + 300, tenantId: 'tenant-a',
      productIds: ['kyc'], scopes: ['verification:create'],
    }) },
    coverageRegistry: { version: 'test', entries: [] },
    providerAdapters: [],
  };
  let server;
  try {
    server = createVerificationServer(runtime);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/products/kyc/verifications`, {
      method: 'POST',
      headers: { authorization: `Bearer ${'a'.repeat(40)}`, 'content-type': 'text/plain' },
      body: 'ignored',
    });
    assert.equal(response.status, 503, 'production must reject requests without shared distributed controls');
    assert.equal((await response.json()).error.code, 'distributed_abuse_control_unavailable');
  } finally {
    if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
    if (previous.endpoint === undefined) delete process.env.METADUSK_CF_ABUSE_CONTROL_URL;
    else process.env.METADUSK_CF_ABUSE_CONTROL_URL = previous.endpoint;
    if (previous.secret === undefined) delete process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET;
    else process.env.METADUSK_CF_ABUSE_CONTROL_HMAC_SECRET = previous.secret;
    if (previous.mode === undefined) delete process.env.METADUSK_ABUSE_CONTROL_MODE;
    else process.env.METADUSK_ABUSE_CONTROL_MODE = previous.mode;
  }
});
