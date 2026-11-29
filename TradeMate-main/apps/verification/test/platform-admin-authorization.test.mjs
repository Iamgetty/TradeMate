import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizePlatformAdmin, PlatformAdminAuthorizationError } from '../dist/platform-admin-authorization.js';

const identity = {
  issuer: 'https://identity.example.test/',
  subject: 'opaque-admin-subject',
  audience: 'metadusk-identity-api',
  issuedAt: 1_800_000_000,
  expiresAt: 1_800_000_300,
};
const grants = [{ issuer: identity.issuer, subject: identity.subject }];

test('creates a platform-admin context for an exact issuer/subject grant', () => {
  const context = authorizePlatformAdmin(identity, grants, 'request-1');
  assert.match(context.actorId, /^oidc:[a-f0-9]{64}$/);
  assert.equal(context.requestId, 'request-1');
});

test('rejects an ungranted identity, mismatched issuer and missing request context', () => {
  assert.throws(() => authorizePlatformAdmin({ ...identity, subject: 'other' }, grants, 'request-1'), PlatformAdminAuthorizationError);
  assert.throws(() => authorizePlatformAdmin({ ...identity, issuer: 'https://other.example/' }, grants, 'request-1'), PlatformAdminAuthorizationError);
  assert.throws(() => authorizePlatformAdmin(identity, grants, ''), PlatformAdminAuthorizationError);
});
