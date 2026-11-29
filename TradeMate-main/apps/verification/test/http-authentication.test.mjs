import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  authenticatePlatformAdminRequest,
  authenticateTenantAdminRequest,
  HttpAuthenticationError,
} from '../dist/http-authentication.js';
import { OidcTokenValidator } from '../dist/oidc-token-validation.js';

const issuer = 'https://identity.example.test/';
const audience = 'metadusk-identity-api';
const now = 1_800_000_000_000;
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' };
function encode(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
const token = (() => {
  const input = encode({ alg: 'RS256', typ: 'JWT', kid: 'test-key' }) + '.' +
    encode({ iss: issuer, sub: 'admin-subject', aud: audience,
      iat: Math.floor(now / 1000) - 1, exp: Math.floor(now / 1000) + 300 });
  return input + '.' + sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url');
})();
function validator() {
  return new OidcTokenValidator({
    issuers: [{ issuer, audience, jwksUri: 'https://identity.example.test/jwks' }],
    now: () => now,
    fetcher: async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }),
  });
}
const request = (authorization) => ({ headers: { authorization } });

test('platform admin request requires valid bearer identity and explicit grant', async () => {
  const context = await authenticatePlatformAdminRequest(request('Bearer ' + token), validator(),
    [{ issuer, subject: 'admin-subject' }], 'req-1');
  assert.match(context.actorId, /^oidc:[a-f0-9]{64}$/);
  assert.equal(context.requestId, 'req-1');
  await assert.rejects(() => authenticatePlatformAdminRequest(request('Bearer ' + token), validator(),
    [{ issuer, subject: 'different-subject' }], 'req-2'), HttpAuthenticationError);
});

test('tenant admin request resolves tenant membership from validated identity', async () => {
  const repositories = {
    tenants: { findById: async (id) => ({ id, status: 'active' }) },
    tenantAdmins: { findByIdentity: async (tenantId, identityIssuer, identitySubject) => ({
      id: 'membership-1', tenantId, identityIssuer, identitySubject,
      role: 'owner', status: 'active',
    }) },
  };
  const context = await authenticateTenantAdminRequest(request('Bearer ' + token), validator(),
    'tenant-1', 'req-3', repositories);
  assert.equal(context.tenantId, 'tenant-1');
  assert.equal(context.role, 'owner');
  assert.equal(context.actorId, 'membership-1');
});

test('rejects missing, malformed and non-bearer credentials', async () => {
  for (const authorization of [undefined, 'Basic abc', 'Bearer short', 'Bearer ' + token + ',Bearer ' + token]) {
    await assert.rejects(() => authenticatePlatformAdminRequest(
      request(authorization), validator(), [{ issuer, subject: 'admin-subject' }], 'req-4'),
    HttpAuthenticationError);
  }
});
