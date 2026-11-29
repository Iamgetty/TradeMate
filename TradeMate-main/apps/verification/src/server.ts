import { createServer as createNodeServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { CreateVerificationRequest } from './contracts.js';
import { authorizeProductRequest, AuthorizationError, type AuthorizationRepositories } from './authorization.js';
import { readBearerToken, HttpAuthenticationError, authenticatePlatformAdminRequest, authenticateTenantAdminRequest } from './http-authentication.js';
import type { PlatformAdminIdentityGrant } from './platform-admin-authorization.js';
import type { OidcTokenValidator } from './oidc-token-validation.js';
import { provisionTenant, TenantProvisioningError } from './tenant-provisioning.js';
import { createIntegrationApiKey, revokeIntegrationApiKey } from './key-lifecycle.js';
import type { CreateIntegrationKeyInput } from './key-lifecycle.js';
import type { TenantAdminAuthorizationRepositories } from './tenant-admin-authorization.js';
import { acceptVerificationRequest, VerificationAcceptanceError } from './verification-acceptance.js';
import type { VeriFirePersistence } from './repository-contracts.js';
import { resolveCountryCoverage, CoverageUnavailableError, type ApprovedProviderAdapter, type CountryCoverageRegistry } from './country-coverage.js';

const API_VERSION = 'v1';
const CATALOG_URL = new URL('../../../packages/verification-cli/catalog/products.json', import.meta.url);
const MAX_REQUEST_BYTES = 16_384;

interface CatalogueRelease { version: string; status: string }
interface CatalogueProduct { id: string; name: string; description: string; versions: CatalogueRelease[] }
interface ProductCatalogue { schemaVersion: number; products: CatalogueProduct[] }

export interface VerificationHttpRuntime {
  /** A real adapter must provide ACID transactions and tenant-scoped repositories. */
  persistence: VeriFirePersistence;
  /** Explicitly approved country coverage and enabled provider routing metadata. */
  coverageRegistry: CountryCoverageRegistry;
  providerAdapters: readonly ApprovedProviderAdapter[];
  oidcValidator: OidcTokenValidator;
  platformAdminGrants: readonly PlatformAdminIdentityGrant[];
}

let cachedCatalogue: ProductCatalogue | undefined;
async function loadCatalogue(): Promise<ProductCatalogue> {
  if (!cachedCatalogue) {
    const parsed = JSON.parse(await readFile(fileURLToPath(CATALOG_URL), 'utf8')) as ProductCatalogue;
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.products)) throw new Error('Product catalogue schema is invalid.');
    cachedCatalogue = parsed;
  }
  return cachedCatalogue;
}
function sendJson(response: ServerResponse, status: number, body: unknown, headOnly = false): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(payload) });
  response.end(headOnly ? undefined : payload);
}
function requestId(): string { return crypto.randomUUID(); }

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}
function parseVerificationRequest(value: unknown): CreateVerificationRequest | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['kind', 'countryCode', 'subject', 'consent', 'callback'])) return null;
  if (typeof value.kind !== 'string' || typeof value.countryCode !== 'string' ||
      !isObject(value.subject) || !hasOnlyKeys(value.subject, ['reference', 'type']) ||
      !isObject(value.consent) || !hasOnlyKeys(value.consent, ['captured', 'capturedAt', 'noticeVersion'])) return null;
  if (value.callback !== undefined && (!isObject(value.callback) || !hasOnlyKeys(value.callback, ['eventProfile']))) return null;
  if (typeof value.subject.reference !== 'string' ||
      (value.subject.type !== 'individual' && value.subject.type !== 'business') ||
      typeof value.consent.captured !== 'boolean' || typeof value.consent.capturedAt !== 'string' ||
      typeof value.consent.noticeVersion !== 'string' ||
      (value.callback !== undefined && value.callback.eventProfile !== 'standard')) return null;
  return value as unknown as CreateVerificationRequest;
}
async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentType = request.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new HttpBodyError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
  }
  const declaredLength = request.headers['content-length'];
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_REQUEST_BYTES)) {
    throw new HttpBodyError(413, 'request_too_large', 'The request body exceeds the allowed size.');
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_REQUEST_BYTES) throw new HttpBodyError(413, 'request_too_large', 'The request body exceeds the allowed size.');
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
  catch { throw new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); }
}
class HttpBodyError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
function authorizationRepositories(persistence: VeriFirePersistence): AuthorizationRepositories {
  return {
    findApiKeyByPrefix: (prefix) => persistence.withTransaction((tx) => tx.apiKeys.findByPrefix(prefix)),
    findTenantById: (tenantId) => persistence.withTransaction((tx) => tx.tenants.findById(tenantId)),
    findProductEntitlement: (tenantId, productId) => persistence.withTransaction((tx) => tx.entitlements.findForProduct(tenantId, productId)),
  };
}

function tenantAdminRepositories(persistence: VeriFirePersistence): TenantAdminAuthorizationRepositories {
  return {
    tenants: { findById: (tenantId) => persistence.withTransaction((tx) => tx.tenants.findById(tenantId)) },
    tenantAdmins: { findByIdentity: (tenantId, issuer, subject) =>
      persistence.withTransaction((tx) => tx.tenantAdmins.findByIdentity(tenantId, issuer, subject)) },
  };
}
function parseProvisionInput(value: unknown, ownerIdentityToken: unknown): {
  requestKey: string;
  ownerIdentityToken: string;
  products: Array<{ productId: string; startsAt: string; expiresAt: string | null }>;
} | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['requestKey', 'ownerIdentityToken', 'products']) ||
      typeof value.requestKey !== 'string' || typeof value.ownerIdentityToken !== 'string' ||
      !Array.isArray(value.products) || value.products.length < 1 || value.products.length > 32) return null;
  const products: Array<{ productId: string; startsAt: string; expiresAt: string | null }> = [];
  for (const product of value.products) {
    if (!isObject(product) || !hasOnlyKeys(product, ['productId', 'startsAt', 'expiresAt']) ||
        typeof product.productId !== 'string' || typeof product.startsAt !== 'string' ||
        !(product.expiresAt === null || typeof product.expiresAt === 'string')) return null;
    products.push({ productId: product.productId, startsAt: product.startsAt, expiresAt: product.expiresAt as string | null });
  }
  return { requestKey: value.requestKey, ownerIdentityToken: value.ownerIdentityToken, products };
}
function parseCreateKeyInput(value: unknown): CreateIntegrationKeyInput | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['scopes', 'expiresAt']) || !Array.isArray(value.scopes) ||
      !(value.expiresAt === null || typeof value.expiresAt === 'string') ||
      value.scopes.some((scope) => typeof scope !== 'string')) return null;
  return { scopes: value.scopes as string[], expiresAt: value.expiresAt as string | null };
}
async function provisionTenantRoute(request: IncomingMessage, response: ServerResponse, id: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Platform administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticatePlatformAdminRequest(request, runtime.oidcValidator, runtime.platformAdminGrants, id); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Platform administrator authentication is required.', requestId: id } }); return; }
  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) { const e = error instanceof HttpBodyError ? error : new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); sendJson(response, e.status, { error: { code: e.code, message: e.message, requestId: id } }); return; }
  const input = parseProvisionInput(body, undefined);
  if (!input) { sendJson(response, 400, { error: { code: 'invalid_request', message: 'The provisioning request is invalid.', requestId: id } }); return; }
  try {
    const owner = await runtime.oidcValidator.validate(input.ownerIdentityToken);
    const result = await provisionTenant(runtime.persistence, admin, {
      requestKey: input.requestKey,
      owner: { issuer: owner.issuer, subject: owner.subject },
      products: input.products,
    });
    sendJson(response, result.replayed ? 200 : 201, { tenantId: result.tenantId, ownerMembershipId: result.ownerMembershipId, productIds: result.productIds, replayed: result.replayed, requestId: id });
  } catch (error) {
    if (error instanceof TenantProvisioningError) sendJson(response, 409, { error: { code: 'provisioning_conflict', message: error.message, requestId: id } });
    else sendJson(response, 401, { error: { code: 'owner_identity_invalid', message: 'The owner identity token is invalid or not authorized.', requestId: id } });
  }
}
async function createTenantKeyRoute(request: IncomingMessage, response: ServerResponse, id: string, tenantId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Tenant administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticateTenantAdminRequest(request, runtime.oidcValidator, tenantId, id, tenantAdminRepositories(runtime.persistence)); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Tenant administrator authentication is required.', requestId: id } }); return; }
  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) { const e = error instanceof HttpBodyError ? error : new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); sendJson(response, e.status, { error: { code: e.code, message: e.message, requestId: id } }); return; }
  const input = parseCreateKeyInput(body);
  if (!input) { sendJson(response, 400, { error: { code: 'invalid_request', message: 'The API-key request is invalid.', requestId: id } }); return; }
  try {
    const created = await createIntegrationApiKey(runtime.persistence, admin, input);
    // Plaintext is returned exactly once; persistence retains only its verifier.
    sendJson(response, 201, { id: created.id, key: created.plaintext, prefix: created.prefix, expiresAt: created.expiresAt, requestId: id });
  } catch {
    sendJson(response, 400, { error: { code: 'invalid_api_key_request', message: 'The API-key request could not be completed.', requestId: id } });
  }
}
async function revokeTenantKeyRoute(request: IncomingMessage, response: ServerResponse, id: string, tenantId: string, keyId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Tenant administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticateTenantAdminRequest(request, runtime.oidcValidator, tenantId, id, tenantAdminRepositories(runtime.persistence)); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Tenant administrator authentication is required.', requestId: id } }); return; }
  try {
    const revoked = await revokeIntegrationApiKey(runtime.persistence, admin, keyId);
    sendJson(response, revoked ? 200 : 404, revoked ? { id: keyId, status: 'revoked', requestId: id } : { error: { code: 'key_not_found', message: 'The API key does not exist for this tenant.', requestId: id } });
  } catch {
    sendJson(response, 500, { error: { code: 'internal_error', message: 'The API key could not be revoked.', requestId: id } });
  }
}

async function createVerification(request: IncomingMessage, response: ServerResponse, id: string, productId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) {
    sendJson(response, 503, { error: { code: 'verification_unavailable', message: 'Verification submission is not configured on this service.', requestId: id } });
    return;
  }
  let bearer: string;
  try { bearer = readBearerToken(request); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Authentication is required.', requestId: id } }); return; }

  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) {
    if (error instanceof HttpBodyError) sendJson(response, error.status, { error: { code: error.code, message: error.message, requestId: id } });
    else sendJson(response, 400, { error: { code: 'invalid_request', message: 'The request body could not be read.', requestId: id } });
    return;
  }
  const verificationRequest = parseVerificationRequest(body);
  if (!verificationRequest) {
    sendJson(response, 400, { error: { code: 'invalid_request', message: 'The request must contain only the documented verification fields.', requestId: id } });
    return;
  }
  const idempotencyKey = request.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length > 128) {
    sendJson(response, 400, { error: { code: 'idempotency_key_required', message: 'A valid Idempotency-Key header is required.', requestId: id } });
    return;
  }

  try {
    const authorization = await authorizeProductRequest(bearer, productId, authorizationRepositories(runtime.persistence));
    const coverage = resolveCountryCoverage(runtime.coverageRegistry, runtime.providerAdapters, {
      countryCode: verificationRequest.countryCode,
      productId,
      subjectType: verificationRequest.subject.type === 'individual' ? 'person' : 'business',
      assuranceLevel: 'standard',
    });
    const accepted = await acceptVerificationRequest(runtime.persistence, {
      authorization,
      requestId: id,
      idempotencyKey,
      request: verificationRequest,
      policyVersion: coverage.coverage.policyVersion,
    });
    response.setHeader('location', `/${API_VERSION}/verifications/${accepted.verification.id}`);
    if (accepted.replayed) response.setHeader('idempotency-replayed', 'true');
    sendJson(response, 202, {
      apiVersion: API_VERSION,
      id: accepted.verification.id,
      status: accepted.verification.status,
      product: productId,
      countryCode: accepted.verification.countryCode,
      policyVersion: accepted.verification.policyVersion,
      createdAt: accepted.verification.createdAt,
      requestId: id,
    });
  } catch (error) {
    if (error instanceof CoverageUnavailableError) {
      sendJson(response, 422, { error: { code: 'coverage_unavailable', message: error.message, requestId: id } });
    } else if (error instanceof VerificationAcceptanceError) {
      const status = error.code === 'invalid_request' ? 400 : error.code === 'not_authorized' ? 403 : 409;
      sendJson(response, status, { error: { code: error.code, message: error.message, requestId: id } });
    } else if (error instanceof AuthorizationError) {
      // Do not disclose whether the key, tenant, or entitlement failed.
      sendJson(response, 401, { error: { code: 'unauthorized', message: 'The supplied credentials are not authorized.', requestId: id } });
    } else {
      // Repository outages and unexpected failures are not authentication failures.
      sendJson(response, 500, { error: { code: 'internal_error', message: 'The verification request could not be processed.', requestId: id } });
    }
  }
}

async function route(request: IncomingMessage, response: ServerResponse, runtime?: VerificationHttpRuntime): Promise<void> {
  const id = requestId();
  const method = request.method ?? 'GET';
  const url = new URL(request.url ?? '/', 'http://localhost');
  const tenantKeyMatch = new RegExp(`^/${API_VERSION}/tenants/([A-Za-z0-9_-]{1,128})/api-keys(?:/([A-Za-z0-9_-]{1,128}))?import { createServer as createNodeServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { CreateVerificationRequest } from './contracts.js';
import { authorizeProductRequest, AuthorizationError, type AuthorizationRepositories } from './authorization.js';
import { readBearerToken, HttpAuthenticationError, authenticatePlatformAdminRequest, authenticateTenantAdminRequest } from './http-authentication.js';
import type { PlatformAdminIdentityGrant } from './platform-admin-authorization.js';
import type { OidcTokenValidator } from './oidc-token-validation.js';
import { provisionTenant, TenantProvisioningError } from './tenant-provisioning.js';
import { createIntegrationApiKey, revokeIntegrationApiKey } from './key-lifecycle.js';
import type { CreateIntegrationKeyInput } from './key-lifecycle.js';
import type { TenantAdminAuthorizationRepositories } from './tenant-admin-authorization.js';
import { acceptVerificationRequest, VerificationAcceptanceError } from './verification-acceptance.js';
import type { VeriFirePersistence } from './repository-contracts.js';
import { resolveCountryCoverage, CoverageUnavailableError, type ApprovedProviderAdapter, type CountryCoverageRegistry } from './country-coverage.js';

const API_VERSION = 'v1';
const CATALOG_URL = new URL('../../../packages/verification-cli/catalog/products.json', import.meta.url);
const MAX_REQUEST_BYTES = 16_384;

interface CatalogueRelease { version: string; status: string }
interface CatalogueProduct { id: string; name: string; description: string; versions: CatalogueRelease[] }
interface ProductCatalogue { schemaVersion: number; products: CatalogueProduct[] }

export interface VerificationHttpRuntime {
  /** A real adapter must provide ACID transactions and tenant-scoped repositories. */
  persistence: VeriFirePersistence;
  /** Explicitly approved country coverage and enabled provider routing metadata. */
  coverageRegistry: CountryCoverageRegistry;
  providerAdapters: readonly ApprovedProviderAdapter[];
  oidcValidator: OidcTokenValidator;
  platformAdminGrants: readonly PlatformAdminIdentityGrant[];
}

let cachedCatalogue: ProductCatalogue | undefined;
async function loadCatalogue(): Promise<ProductCatalogue> {
  if (!cachedCatalogue) {
    const parsed = JSON.parse(await readFile(fileURLToPath(CATALOG_URL), 'utf8')) as ProductCatalogue;
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.products)) throw new Error('Product catalogue schema is invalid.');
    cachedCatalogue = parsed;
  }
  return cachedCatalogue;
}
function sendJson(response: ServerResponse, status: number, body: unknown, headOnly = false): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(payload) });
  response.end(headOnly ? undefined : payload);
}
function requestId(): string { return crypto.randomUUID(); }

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}
function parseVerificationRequest(value: unknown): CreateVerificationRequest | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['kind', 'countryCode', 'subject', 'consent', 'callback'])) return null;
  if (typeof value.kind !== 'string' || typeof value.countryCode !== 'string' ||
      !isObject(value.subject) || !hasOnlyKeys(value.subject, ['reference', 'type']) ||
      !isObject(value.consent) || !hasOnlyKeys(value.consent, ['captured', 'capturedAt', 'noticeVersion'])) return null;
  if (value.callback !== undefined && (!isObject(value.callback) || !hasOnlyKeys(value.callback, ['eventProfile']))) return null;
  if (typeof value.subject.reference !== 'string' ||
      (value.subject.type !== 'individual' && value.subject.type !== 'business') ||
      typeof value.consent.captured !== 'boolean' || typeof value.consent.capturedAt !== 'string' ||
      typeof value.consent.noticeVersion !== 'string' ||
      (value.callback !== undefined && value.callback.eventProfile !== 'standard')) return null;
  return value as unknown as CreateVerificationRequest;
}
async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentType = request.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new HttpBodyError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
  }
  const declaredLength = request.headers['content-length'];
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_REQUEST_BYTES)) {
    throw new HttpBodyError(413, 'request_too_large', 'The request body exceeds the allowed size.');
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_REQUEST_BYTES) throw new HttpBodyError(413, 'request_too_large', 'The request body exceeds the allowed size.');
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
  catch { throw new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); }
}
class HttpBodyError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
function authorizationRepositories(persistence: VeriFirePersistence): AuthorizationRepositories {
  return {
    findApiKeyByPrefix: (prefix) => persistence.withTransaction((tx) => tx.apiKeys.findByPrefix(prefix)),
    findTenantById: (tenantId) => persistence.withTransaction((tx) => tx.tenants.findById(tenantId)),
    findProductEntitlement: (tenantId, productId) => persistence.withTransaction((tx) => tx.entitlements.findForProduct(tenantId, productId)),
  };
}

function tenantAdminRepositories(persistence: VeriFirePersistence): TenantAdminAuthorizationRepositories {
  return {
    tenants: { findById: (tenantId) => persistence.withTransaction((tx) => tx.tenants.findById(tenantId)) },
    tenantAdmins: { findByIdentity: (tenantId, issuer, subject) =>
      persistence.withTransaction((tx) => tx.tenantAdmins.findByIdentity(tenantId, issuer, subject)) },
  };
}
function parseProvisionInput(value: unknown, ownerIdentityToken: unknown): {
  requestKey: string;
  ownerIdentityToken: string;
  products: Array<{ productId: string; startsAt: string; expiresAt: string | null }>;
} | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['requestKey', 'ownerIdentityToken', 'products']) ||
      typeof value.requestKey !== 'string' || typeof value.ownerIdentityToken !== 'string' ||
      !Array.isArray(value.products) || value.products.length < 1 || value.products.length > 32) return null;
  const products: Array<{ productId: string; startsAt: string; expiresAt: string | null }> = [];
  for (const product of value.products) {
    if (!isObject(product) || !hasOnlyKeys(product, ['productId', 'startsAt', 'expiresAt']) ||
        typeof product.productId !== 'string' || typeof product.startsAt !== 'string' ||
        !(product.expiresAt === null || typeof product.expiresAt === 'string')) return null;
    products.push({ productId: product.productId, startsAt: product.startsAt, expiresAt: product.expiresAt as string | null });
  }
  return { requestKey: value.requestKey, ownerIdentityToken: value.ownerIdentityToken, products };
}
function parseCreateKeyInput(value: unknown): CreateIntegrationKeyInput | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['scopes', 'expiresAt']) || !Array.isArray(value.scopes) ||
      !(value.expiresAt === null || typeof value.expiresAt === 'string') ||
      value.scopes.some((scope) => typeof scope !== 'string')) return null;
  return { scopes: value.scopes as string[], expiresAt: value.expiresAt as string | null };
}
async function provisionTenantRoute(request: IncomingMessage, response: ServerResponse, id: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Platform administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticatePlatformAdminRequest(request, runtime.oidcValidator, runtime.platformAdminGrants, id); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Platform administrator authentication is required.', requestId: id } }); return; }
  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) { const e = error instanceof HttpBodyError ? error : new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); sendJson(response, e.status, { error: { code: e.code, message: e.message, requestId: id } }); return; }
  const input = parseProvisionInput(body, undefined);
  if (!input) { sendJson(response, 400, { error: { code: 'invalid_request', message: 'The provisioning request is invalid.', requestId: id } }); return; }
  try {
    const owner = await runtime.oidcValidator.validate(input.ownerIdentityToken);
    const result = await provisionTenant(runtime.persistence, admin, {
      requestKey: input.requestKey,
      owner: { issuer: owner.issuer, subject: owner.subject },
      products: input.products,
    });
    sendJson(response, result.replayed ? 200 : 201, { tenantId: result.tenantId, ownerMembershipId: result.ownerMembershipId, productIds: result.productIds, replayed: result.replayed, requestId: id });
  } catch (error) {
    if (error instanceof TenantProvisioningError) sendJson(response, 409, { error: { code: 'provisioning_conflict', message: error.message, requestId: id } });
    else sendJson(response, 401, { error: { code: 'owner_identity_invalid', message: 'The owner identity token is invalid or not authorized.', requestId: id } });
  }
}
async function createTenantKeyRoute(request: IncomingMessage, response: ServerResponse, id: string, tenantId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Tenant administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticateTenantAdminRequest(request, runtime.oidcValidator, tenantId, id, tenantAdminRepositories(runtime.persistence)); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Tenant administrator authentication is required.', requestId: id } }); return; }
  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) { const e = error instanceof HttpBodyError ? error : new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); sendJson(response, e.status, { error: { code: e.code, message: e.message, requestId: id } }); return; }
  const input = parseCreateKeyInput(body);
  if (!input) { sendJson(response, 400, { error: { code: 'invalid_request', message: 'The API-key request is invalid.', requestId: id } }); return; }
  try {
    const created = await createIntegrationApiKey(runtime.persistence, admin, input);
    // Plaintext is returned exactly once; persistence retains only its verifier.
    sendJson(response, 201, { id: created.id, key: created.plaintext, prefix: created.prefix, expiresAt: created.expiresAt, requestId: id });
  } catch {
    sendJson(response, 400, { error: { code: 'invalid_api_key_request', message: 'The API-key request could not be completed.', requestId: id } });
  }
}
async function revokeTenantKeyRoute(request: IncomingMessage, response: ServerResponse, id: string, tenantId: string, keyId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Tenant administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticateTenantAdminRequest(request, runtime.oidcValidator, tenantId, id, tenantAdminRepositories(runtime.persistence)); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Tenant administrator authentication is required.', requestId: id } }); return; }
  try {
    const revoked = await revokeIntegrationApiKey(runtime.persistence, admin, keyId);
    sendJson(response, revoked ? 200 : 404, revoked ? { id: keyId, status: 'revoked', requestId: id } : { error: { code: 'key_not_found', message: 'The API key does not exist for this tenant.', requestId: id } });
  } catch {
    sendJson(response, 500, { error: { code: 'internal_error', message: 'The API key could not be revoked.', requestId: id } });
  }
}

async function createVerification(request: IncomingMessage, response: ServerResponse, id: string, productId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) {
    sendJson(response, 503, { error: { code: 'verification_unavailable', message: 'Verification submission is not configured on this service.', requestId: id } });
    return;
  }
  let bearer: string;
  try { bearer = readBearerToken(request); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Authentication is required.', requestId: id } }); return; }

  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) {
    if (error instanceof HttpBodyError) sendJson(response, error.status, { error: { code: error.code, message: error.message, requestId: id } });
    else sendJson(response, 400, { error: { code: 'invalid_request', message: 'The request body could not be read.', requestId: id } });
    return;
  }
  const verificationRequest = parseVerificationRequest(body);
  if (!verificationRequest) {
    sendJson(response, 400, { error: { code: 'invalid_request', message: 'The request must contain only the documented verification fields.', requestId: id } });
    return;
  }
  const idempotencyKey = request.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length > 128) {
    sendJson(response, 400, { error: { code: 'idempotency_key_required', message: 'A valid Idempotency-Key header is required.', requestId: id } });
    return;
  }

  try {
    const authorization = await authorizeProductRequest(bearer, productId, authorizationRepositories(runtime.persistence));
    const coverage = resolveCountryCoverage(runtime.coverageRegistry, runtime.providerAdapters, {
      countryCode: verificationRequest.countryCode,
      productId,
      subjectType: verificationRequest.subject.type === 'individual' ? 'person' : 'business',
      assuranceLevel: 'standard',
    });
    const accepted = await acceptVerificationRequest(runtime.persistence, {
      authorization,
      requestId: id,
      idempotencyKey,
      request: verificationRequest,
      policyVersion: coverage.coverage.policyVersion,
    });
    response.setHeader('location', `/${API_VERSION}/verifications/${accepted.verification.id}`);
    if (accepted.replayed) response.setHeader('idempotency-replayed', 'true');
    sendJson(response, 202, {
      apiVersion: API_VERSION,
      id: accepted.verification.id,
      status: accepted.verification.status,
      product: productId,
      countryCode: accepted.verification.countryCode,
      policyVersion: accepted.verification.policyVersion,
      createdAt: accepted.verification.createdAt,
      requestId: id,
    });
  } catch (error) {
    if (error instanceof CoverageUnavailableError) {
      sendJson(response, 422, { error: { code: 'coverage_unavailable', message: error.message, requestId: id } });
    } else if (error instanceof VerificationAcceptanceError) {
      const status = error.code === 'invalid_request' ? 400 : error.code === 'not_authorized' ? 403 : 409;
      sendJson(response, status, { error: { code: error.code, message: error.message, requestId: id } });
    } else if (error instanceof AuthorizationError) {
      // Do not disclose whether the key, tenant, or entitlement failed.
      sendJson(response, 401, { error: { code: 'unauthorized', message: 'The supplied credentials are not authorized.', requestId: id } });
    } else {
      // Repository outages and unexpected failures are not authentication failures.
      sendJson(response, 500, { error: { code: 'internal_error', message: 'The verification request could not be processed.', requestId: id } });
    }
  }
}

async function route(request: IncomingMessage, response: ServerResponse, runtime?: VerificationHttpRuntime): Promise<void> {
  const id = requestId();
  const method = request.method ?? 'GET';
  const url = new URL(request.url ?? '/', 'http://localhost');
).exec(url.pathname);
  if (method === 'POST' && url.pathname === `/${API_VERSION}/platform/tenants`) {
    await provisionTenantRoute(request, response, id, runtime); return;
  }
  if (method === 'POST' && tenantKeyMatch && !tenantKeyMatch[2]) {
    await createTenantKeyRoute(request, response, id, tenantKeyMatch[1]!, runtime); return;
  }
  if (method === 'DELETE' && tenantKeyMatch?.[2]) {
    await revokeTenantKeyRoute(request, response, id, tenantKeyMatch[1]!, tenantKeyMatch[2], runtime); return;
  }
  if (method === 'POST') {
    const verificationMatch = new RegExp(`^/${API_VERSION}/products/([a-z][a-z0-9-]*)/verificationsimport { createServer as createNodeServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { CreateVerificationRequest } from './contracts.js';
import { authorizeProductRequest, AuthorizationError, type AuthorizationRepositories } from './authorization.js';
import { readBearerToken, HttpAuthenticationError, authenticatePlatformAdminRequest, authenticateTenantAdminRequest } from './http-authentication.js';
import type { PlatformAdminIdentityGrant } from './platform-admin-authorization.js';
import type { OidcTokenValidator } from './oidc-token-validation.js';
import { provisionTenant, TenantProvisioningError } from './tenant-provisioning.js';
import { createIntegrationApiKey, revokeIntegrationApiKey } from './key-lifecycle.js';
import type { CreateIntegrationKeyInput } from './key-lifecycle.js';
import type { TenantAdminAuthorizationRepositories } from './tenant-admin-authorization.js';
import { acceptVerificationRequest, VerificationAcceptanceError } from './verification-acceptance.js';
import type { VeriFirePersistence } from './repository-contracts.js';
import { resolveCountryCoverage, CoverageUnavailableError, type ApprovedProviderAdapter, type CountryCoverageRegistry } from './country-coverage.js';

const API_VERSION = 'v1';
const CATALOG_URL = new URL('../../../packages/verification-cli/catalog/products.json', import.meta.url);
const MAX_REQUEST_BYTES = 16_384;

interface CatalogueRelease { version: string; status: string }
interface CatalogueProduct { id: string; name: string; description: string; versions: CatalogueRelease[] }
interface ProductCatalogue { schemaVersion: number; products: CatalogueProduct[] }

export interface VerificationHttpRuntime {
  /** A real adapter must provide ACID transactions and tenant-scoped repositories. */
  persistence: VeriFirePersistence;
  /** Explicitly approved country coverage and enabled provider routing metadata. */
  coverageRegistry: CountryCoverageRegistry;
  providerAdapters: readonly ApprovedProviderAdapter[];
  oidcValidator: OidcTokenValidator;
  platformAdminGrants: readonly PlatformAdminIdentityGrant[];
}

let cachedCatalogue: ProductCatalogue | undefined;
async function loadCatalogue(): Promise<ProductCatalogue> {
  if (!cachedCatalogue) {
    const parsed = JSON.parse(await readFile(fileURLToPath(CATALOG_URL), 'utf8')) as ProductCatalogue;
    if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.products)) throw new Error('Product catalogue schema is invalid.');
    cachedCatalogue = parsed;
  }
  return cachedCatalogue;
}
function sendJson(response: ServerResponse, status: number, body: unknown, headOnly = false): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': Buffer.byteLength(payload) });
  response.end(headOnly ? undefined : payload);
}
function requestId(): string { return crypto.randomUUID(); }

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}
function parseVerificationRequest(value: unknown): CreateVerificationRequest | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['kind', 'countryCode', 'subject', 'consent', 'callback'])) return null;
  if (typeof value.kind !== 'string' || typeof value.countryCode !== 'string' ||
      !isObject(value.subject) || !hasOnlyKeys(value.subject, ['reference', 'type']) ||
      !isObject(value.consent) || !hasOnlyKeys(value.consent, ['captured', 'capturedAt', 'noticeVersion'])) return null;
  if (value.callback !== undefined && (!isObject(value.callback) || !hasOnlyKeys(value.callback, ['eventProfile']))) return null;
  if (typeof value.subject.reference !== 'string' ||
      (value.subject.type !== 'individual' && value.subject.type !== 'business') ||
      typeof value.consent.captured !== 'boolean' || typeof value.consent.capturedAt !== 'string' ||
      typeof value.consent.noticeVersion !== 'string' ||
      (value.callback !== undefined && value.callback.eventProfile !== 'standard')) return null;
  return value as unknown as CreateVerificationRequest;
}
async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentType = request.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new HttpBodyError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
  }
  const declaredLength = request.headers['content-length'];
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_REQUEST_BYTES)) {
    throw new HttpBodyError(413, 'request_too_large', 'The request body exceeds the allowed size.');
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_REQUEST_BYTES) throw new HttpBodyError(413, 'request_too_large', 'The request body exceeds the allowed size.');
    chunks.push(buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
  catch { throw new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); }
}
class HttpBodyError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
function authorizationRepositories(persistence: VeriFirePersistence): AuthorizationRepositories {
  return {
    findApiKeyByPrefix: (prefix) => persistence.withTransaction((tx) => tx.apiKeys.findByPrefix(prefix)),
    findTenantById: (tenantId) => persistence.withTransaction((tx) => tx.tenants.findById(tenantId)),
    findProductEntitlement: (tenantId, productId) => persistence.withTransaction((tx) => tx.entitlements.findForProduct(tenantId, productId)),
  };
}

function tenantAdminRepositories(persistence: VeriFirePersistence): TenantAdminAuthorizationRepositories {
  return {
    tenants: { findById: (tenantId) => persistence.withTransaction((tx) => tx.tenants.findById(tenantId)) },
    tenantAdmins: { findByIdentity: (tenantId, issuer, subject) =>
      persistence.withTransaction((tx) => tx.tenantAdmins.findByIdentity(tenantId, issuer, subject)) },
  };
}
function parseProvisionInput(value: unknown, ownerIdentityToken: unknown): {
  requestKey: string;
  ownerIdentityToken: string;
  products: Array<{ productId: string; startsAt: string; expiresAt: string | null }>;
} | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['requestKey', 'ownerIdentityToken', 'products']) ||
      typeof value.requestKey !== 'string' || typeof value.ownerIdentityToken !== 'string' ||
      !Array.isArray(value.products) || value.products.length < 1 || value.products.length > 32) return null;
  const products: Array<{ productId: string; startsAt: string; expiresAt: string | null }> = [];
  for (const product of value.products) {
    if (!isObject(product) || !hasOnlyKeys(product, ['productId', 'startsAt', 'expiresAt']) ||
        typeof product.productId !== 'string' || typeof product.startsAt !== 'string' ||
        !(product.expiresAt === null || typeof product.expiresAt === 'string')) return null;
    products.push({ productId: product.productId, startsAt: product.startsAt, expiresAt: product.expiresAt as string | null });
  }
  return { requestKey: value.requestKey, ownerIdentityToken: value.ownerIdentityToken, products };
}
function parseCreateKeyInput(value: unknown): CreateIntegrationKeyInput | null {
  if (!isObject(value) || !hasOnlyKeys(value, ['scopes', 'expiresAt']) || !Array.isArray(value.scopes) ||
      !(value.expiresAt === null || typeof value.expiresAt === 'string') ||
      value.scopes.some((scope) => typeof scope !== 'string')) return null;
  return { scopes: value.scopes as string[], expiresAt: value.expiresAt as string | null };
}
async function provisionTenantRoute(request: IncomingMessage, response: ServerResponse, id: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Platform administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticatePlatformAdminRequest(request, runtime.oidcValidator, runtime.platformAdminGrants, id); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Platform administrator authentication is required.', requestId: id } }); return; }
  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) { const e = error instanceof HttpBodyError ? error : new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); sendJson(response, e.status, { error: { code: e.code, message: e.message, requestId: id } }); return; }
  const input = parseProvisionInput(body, undefined);
  if (!input) { sendJson(response, 400, { error: { code: 'invalid_request', message: 'The provisioning request is invalid.', requestId: id } }); return; }
  try {
    const owner = await runtime.oidcValidator.validate(input.ownerIdentityToken);
    const result = await provisionTenant(runtime.persistence, admin, {
      requestKey: input.requestKey,
      owner: { issuer: owner.issuer, subject: owner.subject },
      products: input.products,
    });
    sendJson(response, result.replayed ? 200 : 201, { tenantId: result.tenantId, ownerMembershipId: result.ownerMembershipId, productIds: result.productIds, replayed: result.replayed, requestId: id });
  } catch (error) {
    if (error instanceof TenantProvisioningError) sendJson(response, 409, { error: { code: 'provisioning_conflict', message: error.message, requestId: id } });
    else sendJson(response, 401, { error: { code: 'owner_identity_invalid', message: 'The owner identity token is invalid or not authorized.', requestId: id } });
  }
}
async function createTenantKeyRoute(request: IncomingMessage, response: ServerResponse, id: string, tenantId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Tenant administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticateTenantAdminRequest(request, runtime.oidcValidator, tenantId, id, tenantAdminRepositories(runtime.persistence)); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Tenant administrator authentication is required.', requestId: id } }); return; }
  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) { const e = error instanceof HttpBodyError ? error : new HttpBodyError(400, 'invalid_json', 'The request body must contain valid JSON.'); sendJson(response, e.status, { error: { code: e.code, message: e.message, requestId: id } }); return; }
  const input = parseCreateKeyInput(body);
  if (!input) { sendJson(response, 400, { error: { code: 'invalid_request', message: 'The API-key request is invalid.', requestId: id } }); return; }
  try {
    const created = await createIntegrationApiKey(runtime.persistence, admin, input);
    // Plaintext is returned exactly once; persistence retains only its verifier.
    sendJson(response, 201, { id: created.id, key: created.plaintext, prefix: created.prefix, expiresAt: created.expiresAt, requestId: id });
  } catch {
    sendJson(response, 400, { error: { code: 'invalid_api_key_request', message: 'The API-key request could not be completed.', requestId: id } });
  }
}
async function revokeTenantKeyRoute(request: IncomingMessage, response: ServerResponse, id: string, tenantId: string, keyId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) { sendJson(response, 503, { error: { code: 'admin_api_unavailable', message: 'Tenant administration is not configured.', requestId: id } }); return; }
  let admin;
  try { admin = await authenticateTenantAdminRequest(request, runtime.oidcValidator, tenantId, id, tenantAdminRepositories(runtime.persistence)); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Tenant administrator authentication is required.', requestId: id } }); return; }
  try {
    const revoked = await revokeIntegrationApiKey(runtime.persistence, admin, keyId);
    sendJson(response, revoked ? 200 : 404, revoked ? { id: keyId, status: 'revoked', requestId: id } : { error: { code: 'key_not_found', message: 'The API key does not exist for this tenant.', requestId: id } });
  } catch {
    sendJson(response, 500, { error: { code: 'internal_error', message: 'The API key could not be revoked.', requestId: id } });
  }
}

async function createVerification(request: IncomingMessage, response: ServerResponse, id: string, productId: string, runtime?: VerificationHttpRuntime): Promise<void> {
  if (!runtime) {
    sendJson(response, 503, { error: { code: 'verification_unavailable', message: 'Verification submission is not configured on this service.', requestId: id } });
    return;
  }
  let bearer: string;
  try { bearer = readBearerToken(request); }
  catch { sendJson(response, 401, { error: { code: 'unauthorized', message: 'Authentication is required.', requestId: id } }); return; }

  let body: unknown;
  try { body = await readJsonBody(request); }
  catch (error) {
    if (error instanceof HttpBodyError) sendJson(response, error.status, { error: { code: error.code, message: error.message, requestId: id } });
    else sendJson(response, 400, { error: { code: 'invalid_request', message: 'The request body could not be read.', requestId: id } });
    return;
  }
  const verificationRequest = parseVerificationRequest(body);
  if (!verificationRequest) {
    sendJson(response, 400, { error: { code: 'invalid_request', message: 'The request must contain only the documented verification fields.', requestId: id } });
    return;
  }
  const idempotencyKey = request.headers['idempotency-key'];
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length > 128) {
    sendJson(response, 400, { error: { code: 'idempotency_key_required', message: 'A valid Idempotency-Key header is required.', requestId: id } });
    return;
  }

  try {
    const authorization = await authorizeProductRequest(bearer, productId, authorizationRepositories(runtime.persistence));
    const coverage = resolveCountryCoverage(runtime.coverageRegistry, runtime.providerAdapters, {
      countryCode: verificationRequest.countryCode,
      productId,
      subjectType: verificationRequest.subject.type === 'individual' ? 'person' : 'business',
      assuranceLevel: 'standard',
    });
    const accepted = await acceptVerificationRequest(runtime.persistence, {
      authorization,
      requestId: id,
      idempotencyKey,
      request: verificationRequest,
      policyVersion: coverage.coverage.policyVersion,
    });
    response.setHeader('location', `/${API_VERSION}/verifications/${accepted.verification.id}`);
    if (accepted.replayed) response.setHeader('idempotency-replayed', 'true');
    sendJson(response, 202, {
      apiVersion: API_VERSION,
      id: accepted.verification.id,
      status: accepted.verification.status,
      product: productId,
      countryCode: accepted.verification.countryCode,
      policyVersion: accepted.verification.policyVersion,
      createdAt: accepted.verification.createdAt,
      requestId: id,
    });
  } catch (error) {
    if (error instanceof CoverageUnavailableError) {
      sendJson(response, 422, { error: { code: 'coverage_unavailable', message: error.message, requestId: id } });
    } else if (error instanceof VerificationAcceptanceError) {
      const status = error.code === 'invalid_request' ? 400 : error.code === 'not_authorized' ? 403 : 409;
      sendJson(response, status, { error: { code: error.code, message: error.message, requestId: id } });
    } else if (error instanceof AuthorizationError) {
      // Do not disclose whether the key, tenant, or entitlement failed.
      sendJson(response, 401, { error: { code: 'unauthorized', message: 'The supplied credentials are not authorized.', requestId: id } });
    } else {
      // Repository outages and unexpected failures are not authentication failures.
      sendJson(response, 500, { error: { code: 'internal_error', message: 'The verification request could not be processed.', requestId: id } });
    }
  }
}

async function route(request: IncomingMessage, response: ServerResponse, runtime?: VerificationHttpRuntime): Promise<void> {
  const id = requestId();
  const method = request.method ?? 'GET';
  const url = new URL(request.url ?? '/', 'http://localhost');
).exec(url.pathname);
    if (verificationMatch) { await createVerification(request, response, id, verificationMatch[1]!, runtime); return; }
  }
  if (method !== 'GET' && method !== 'HEAD') {
    response.setHeader('allow', 'GET, HEAD, POST, DELETE');
    sendJson(response, 405, { error: { code: 'method_not_allowed', message: 'The requested method is not supported.', requestId: id } });
    return;
  }
  if (url.pathname === '/health/live') {
    sendJson(response, 200, { status: 'ok', service: 'verifire', requestId: id }, method === 'HEAD');
    return;
  }
  if (url.pathname === '/health/ready') {
    try { await loadCatalogue(); sendJson(response, 200, { status: 'ready', checks: { productCatalogue: 'ok' }, requestId: id }, method === 'HEAD'); }
    catch { sendJson(response, 503, { status: 'not_ready', checks: { productCatalogue: 'unavailable' }, requestId: id }, method === 'HEAD'); }
    return;
  }
  if (url.pathname === `/${API_VERSION}/products`) {
    try {
      const catalogue = await loadCatalogue();
      sendJson(response, 200, { apiVersion: API_VERSION, products: catalogue.products.map(({ id: productId, name, description, versions }) => ({ id: productId, name, description, versions: versions.map(({ version, status }) => ({ version, status })) })), requestId: id }, method === 'HEAD');
    } catch {
      sendJson(response, 503, { error: { code: 'catalogue_unavailable', message: 'Product catalogue is temporarily unavailable.', requestId: id } }, method === 'HEAD');
    }
    return;
  }
  const versionMatch = new RegExp(`^/${API_VERSION}/products/([a-z][a-z0-9-]*)/versions$`).exec(url.pathname);
  if (versionMatch) {
    try {
      const catalogue = await loadCatalogue();
      const product = catalogue.products.find((item) => item.id === versionMatch[1]);
      if (!product) { sendJson(response, 404, { error: { code: 'product_not_found', message: 'The requested product does not exist.', requestId: id } }, method === 'HEAD'); return; }
      sendJson(response, 200, { apiVersion: API_VERSION, product: product.id, versions: product.versions, requestId: id }, method === 'HEAD');
    } catch {
      sendJson(response, 503, { error: { code: 'catalogue_unavailable', message: 'Product catalogue is temporarily unavailable.', requestId: id } }, method === 'HEAD');
    }
    return;
  }
  sendJson(response, 404, { error: { code: 'not_found', message: 'The requested endpoint does not exist.', requestId: id } }, method === 'HEAD');
}
export function createVerificationServer(runtime?: VerificationHttpRuntime): Server {
  return createNodeServer((request, response) => {
    void route(request, response, runtime).catch(() => {
      if (!response.headersSent) sendJson(response, 500, { error: { code: 'internal_error', message: 'An unexpected error occurred.', requestId: requestId() } }, request.method === 'HEAD');
      else response.destroy();
    });
  });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number.parseInt(process.env.PORT ?? '8080', 10);
  const host = process.env.HOST ?? '0.0.0.0';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.');
  const server = createVerificationServer();
  server.listen(port, host, () => process.stdout.write(`VeriFire service listening on ${host}:${port}\n`));
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
}
