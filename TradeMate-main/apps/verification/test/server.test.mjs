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

test('unsupported methods are rejected', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/products`, { method: 'PATCH' });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, HEAD');
  });
});

test('all mutating verification and administration endpoints are disabled regardless of injected arguments', async () => {
  await withServer(async (base) => {
    const requests = [
      ['/v1/products/kyc/verifications', 'POST'],
      ['/v1/platform/tenants', 'POST'],
      ['/v1/tenants/tenant_123/api-keys', 'POST'],
      ['/v1/tenants/tenant_123/api-keys/key_123', 'DELETE'],
    ];
    for (const [path, method] of requests) {
      const response = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'DELETE' ? undefined : '{}' });
      assert.equal(response.status, 405, `${method} ${path} must remain disabled`);
      assert.equal(response.headers.get('allow'), 'GET, HEAD');
    }
  });
});

test('server factory accepts no persistence runtime and exposes only read-only routes', async () => {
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
    const response = await fetch(`${base}/v1/products/kyc/verifications`, {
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
    for (const route of ['/health/live', '/health/ready', '/v1/products', '/v1/products/kyc/versions', '/v1/products/not-a-product/versions', '/not-found']) {
      const get = await fetch(`${base}${route}`);
      const head = await fetch(`${base}${route}`, { method: 'HEAD' });
      assert.equal(head.status, get.status, `status mismatch for ${route}`);
      assert.equal(head.headers.get('content-type'), get.headers.get('content-type'), `content-type mismatch for ${route}`);
      assert.equal(head.headers.get('content-length'), get.headers.get('content-length'), `content-length mismatch for ${route}`);
      assert.equal(await head.text(), '', `HEAD response included a body for ${route}`);
    }
  });
});


test('platform tenant provisioning is disabled without runtime configuration', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/v1/platform/tenants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'admin_api_unavailable');
  });
});

test('tenant API-key administration is disabled without runtime configuration', async () => {
  await withServer(async (base) => {
    const create = await fetch(`${base}/v1/tenants/tenant_123/api-keys`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scopes: ['verification:create'], expiresAt: null })
    });
    assert.equal(create.status, 503);
    assert.equal((await create.json()).error.code, 'admin_api_unavailable');
    const revoke = await fetch(`${base}/v1/tenants/tenant_123/api-keys/key_123`, { method: 'DELETE' });
    assert.equal(revoke.status, 503);
    assert.equal((await revoke.json()).error.code, 'admin_api_unavailable');
  });
});

test('platform and tenant administration reject unauthenticated identities before persistence access', async () => {
  let persistenceCalls = 0;
  const runtime = {
    persistence: { withTransaction: async () => { persistenceCalls += 1; throw new Error('unexpected persistence access'); } },
    coverageRegistry: { version: 'test', entries: [] },
    providerAdapters: [],
    oidcValidator: { validate: async () => { throw new OidcTokenValidationError(); } },
    platformAdminGrants: []
  };
  const server = createVerificationServer(runtime);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
  try {
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { authorization: `Bearer ${'a'.repeat(48)}`, 'content-type': 'application/json' };
    const platform = await fetch(`${base}/v1/platform/tenants`, { method: 'POST', headers, body: '{}' });
    assert.equal(platform.status, 401);
    const tenant = await fetch(`${base}/v1/tenants/tenant_123/api-keys`, { method: 'POST', headers, body: '{}' });
    assert.equal(tenant.status, 401);
    assert.equal(persistenceCalls, 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('platform OIDC runtime failures are reported as server errors, not invalid credentials', async () => {
  const runtime = {
    persistence: { withTransaction: async () => { throw new Error('must not touch persistence'); } },
    coverageRegistry: { version: 'test', entries: [] },
    providerAdapters: [],
    oidcValidator: { validate: async () => { throw new Error('JWKS fetch outage'); } },
    platformAdminGrants: []
  };
  const server = createVerificationServer(runtime);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port.');
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/platform/tenants`, {
      method: 'POST',
      headers: { authorization: `Bearer ${'a'.repeat(48)}`, 'content-type': 'application/json' },
      body: '{}'
    });
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error.code, 'internal_error');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
