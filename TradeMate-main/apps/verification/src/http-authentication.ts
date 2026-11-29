import type { IncomingMessage } from 'node:http';
import {
  OidcTokenValidationError,
  OidcTokenValidator,
} from './oidc-token-validation.js';
import {
  authorizePlatformAdmin,
  PlatformAdminAuthorizationError,
  type PlatformAdminIdentityGrant,
} from './platform-admin-authorization.js';
import {
  authorizeTenantAdmin,
  TenantAdminAuthorizationError,
  type TenantAdminAuthorizationRepositories,
} from './tenant-admin-authorization.js';
import type { PlatformAdminContext } from './tenant-provisioning.js';
import type { AuthorizedTenantAdminContext } from './tenant-admin-authorization.js';

export class HttpAuthenticationError extends Error {
  constructor() {
    super('Authentication is required or the supplied identity is not authorized.');
    this.name = 'HttpAuthenticationError';
  }
}

/** Accept exactly one RFC 6750 Bearer credential; never read tokens from URLs or bodies. */
export function readBearerToken(request: Pick<IncomingMessage, 'headers'>): string {
  const authorization = request.headers.authorization;
  if (typeof authorization !== 'string' || authorization.length > 16_500) {
    throw new HttpAuthenticationError();
  }
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(authorization);
  if (!match || match[1]!.length < 32) throw new HttpAuthenticationError();
  return match[1]!;
}

export async function authenticatePlatformAdminRequest(
  request: Pick<IncomingMessage, 'headers'>,
  validator: OidcTokenValidator,
  grants: readonly PlatformAdminIdentityGrant[],
  requestId: string,
): Promise<PlatformAdminContext> {
  try {
    const identity = await validator.validate(readBearerToken(request));
    return authorizePlatformAdmin(identity, grants, requestId);
  } catch (error) {
    if (error instanceof OidcTokenValidationError ||
        error instanceof PlatformAdminAuthorizationError ||
        error instanceof HttpAuthenticationError) throw new HttpAuthenticationError();
    // Unexpected runtime failures must not be disguised as invalid credentials.
    throw error;
  }
}

export async function authenticateTenantAdminRequest(
  request: Pick<IncomingMessage, 'headers'>,
  validator: OidcTokenValidator,
  tenantId: string,
  requestId: string,
  repositories: TenantAdminAuthorizationRepositories,
): Promise<AuthorizedTenantAdminContext> {
  try {
    const identity = await validator.validate(readBearerToken(request));
    return await authorizeTenantAdmin(identity, tenantId, requestId, repositories);
  } catch (error) {
    if (error instanceof OidcTokenValidationError ||
        error instanceof TenantAdminAuthorizationError ||
        error instanceof HttpAuthenticationError) throw new HttpAuthenticationError();
    // Preserve repository/runtime failures so callers return 5xx, not false 401s.
    throw error;
  }
}
