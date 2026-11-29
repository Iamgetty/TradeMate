import { createHash } from 'node:crypto';
import type { ValidatedOidcIdentity } from './oidc-token-validation.js';
import type { PlatformAdminContext } from './tenant-provisioning.js';

export interface PlatformAdminIdentityGrant {
  issuer: string;
  subject: string;
}

export class PlatformAdminAuthorizationError extends Error {
  constructor() {
    super('The authenticated identity is not authorized for platform administration.');
    this.name = 'PlatformAdminAuthorizationError';
  }
}

/**
 * Converts a cryptographically validated OIDC identity into a platform-admin
 * actor context only when its exact issuer/subject pair is explicitly granted.
 * No role, email, group, or tenant value from an untrusted request is accepted.
 */
export function authorizePlatformAdmin(
  identity: ValidatedOidcIdentity,
  grants: readonly PlatformAdminIdentityGrant[],
  requestId: string,
): PlatformAdminContext {
  if (!identity || typeof identity.issuer !== 'string' || !identity.issuer ||
      typeof identity.subject !== 'string' || !identity.subject ||
      !Array.isArray(grants) || typeof requestId !== 'string' || !requestId) {
    throw new PlatformAdminAuthorizationError();
  }
  const allowed = grants.some((grant) =>
    grant && grant.issuer === identity.issuer && grant.subject === identity.subject);
  if (!allowed) throw new PlatformAdminAuthorizationError();
  const actorId = createHash('sha256')
    .update(identity.issuer, 'utf8')
    .update('\0')
    .update(identity.subject, 'utf8')
    .digest('hex');
  return { actorId: `oidc:${actorId}`, requestId };
}
