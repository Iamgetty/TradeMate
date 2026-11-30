import { createServer as createNodeServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { CreateVerificationRequest } from './contracts.js';
import { readBearerToken, BearerTokenError } from './bearer-token.js';
import { OidcTokenValidator, OidcTokenInfrastructureError, OidcTokenValidationError } from './oidc-token-validation.js';
import { authorizeStatelessVerification, StatelessAuthorizationError } from './stateless-authorization.js';
import { executeStatelessVerification } from './stateless-verification.js';
import { VerificationRequestValidationError, isVerificationKindSupportedByProduct } from './request-validation.js';
import { EvidenceParserUnavailableError } from './evidence-validation-process.js';
import { CoverageUnavailableError, isCoverageReviewCurrent, validateCoverageRegistry, type ApprovedProviderAdapter, type CountryCoverageRegistry } from './country-coverage.js';
import { loadVerificationRuntimeFromEnv } from './runtime-config.js';
import { ProviderExecutionError } from './provider-execution.js';
import { ProviderEvidenceValidationError, type ProviderAdapter } from './provider-adapter.js';
import { StatelessTenantRateLimiter } from './stateless-rate-limiter.js';
import { StatelessTenantConcurrencyLimiter } from './stateless-concurrency-limiter.js';
import type { DistributedAbuseControl, DistributedConcurrencyLease } from './distributed-abuse-control.js';
import type { NativeVerificationStage } from './native-verification-pipeline.js';
import { assertProductionEngineQualifications, type EngineQualificationRecord } from './engine-qualification.js';

const API_VERSION = 'v1';
const MAX_REQUEST_BYTES = 14 * 1024 * 1024;
const CATALOG_URL = new URL('../../../packages/verification-cli/catalog/products.json', import.meta.url);

interface CatalogueRelease { version: string; status: string }
interface CatalogueProduct { id: string; name: string; description: string; versions: CatalogueRelease[] }
interface ProductCatalogue { schemaVersion: number; products: CatalogueProduct[] }

export interface VerificationServerRuntime {
  oidcValidator: OidcTokenValidator;
  coverageRegistry: CountryCoverageRegistry;
  providerAdapters: readonly (ApprovedProviderAdapter & ProviderAdapter)[];
  /** Optional native local engines; implementations must be vetted and no-retention. */
  nativeVerificationStages?: readonly NativeVerificationStage[];
  /** Owner/security-approved, independently evaluated engine records; mandatory when native engines run in production. */
  nativeEngineQualifications?: readonly EngineQualificationRecord[];
  /** Process-local mode is for development/test only; production requires shared distributed controls. */
  abuseControlMode?: 'distributed' | 'process-local-single-instance';
  /** Optional process-local in-flight limiter; it is never shared across processes. */
  concurrencyLimiter?: StatelessTenantConcurrencyLimiter;
  /** Required in production: atomically shared tenant rate and concurrency controls. */
  distributedAbuseControl?: DistributedAbuseControl;
}

let cachedCatalogue: ProductCatalogue | undefined;
function countReadyCoverageRoutes(runtime: VerificationServerRuntime | undefined, now = new Date()): number {
  if (!runtime || !Number.isFinite(now.getTime())) return 0;
  return runtime.coverageRegistry.entries.filter((entry) => {
    if (entry.status !== 'live' || Date.parse(entry.effectiveFrom) > now.getTime() ||
        !isCoverageReviewCurrent(entry.reviewedAt, now) ||
        !entry.supportedSubjectTypes.length || !entry.assuranceLevels.length ||
        !entry.approvals.legal || !entry.approvals.providerContract || !entry.approvals.security ||
        !entry.approvals.operations || !entry.approvals.privacyAndTransfer) return false;
    return entry.approvedAdapterKeys.some((key) => runtime.providerAdapters.some((adapter) =>
      adapter.adapterKey === key && adapter.status === 'enabled' &&
      adapter.countryCodes.includes(entry.countryCode) && adapter.productIds.includes(entry.productId) &&
      entry.assuranceLevels.some(level => adapter.assuranceLevels.includes(level)) &&
      adapter.capabilities.countryCodes.includes(entry.countryCode) &&
      adapter.capabilities.verificationKinds.some((kind) => isVerificationKindSupportedByProduct(entry.productId, kind))
    ));
  }).length;
}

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
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(payload),
  });
  response.end(headOnly ? undefined : payload);
}

function discardRequestBody(request: IncomingMessage): void {
  // Drain rejected uploads without buffering them or invoking verification code.
  request.resume();
}

function sendError(response: ServerResponse, status: number, code: string, message: string, id: string): void {
  sendJson(response, status, { error: { code, message, requestId: id } });
}

function requestId(): string { return crypto.randomUUID(); }

class RequestBodyTooLargeError extends Error {}
class InvalidRequestBodyError extends Error {}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentType = request.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType)) {
    request.resume();
    throw new InvalidRequestBodyError();
  }
  const contentLength = request.headers['content-length'];
  if (contentLength !== undefined && (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_REQUEST_BYTES)) {
    request.resume();
    throw new RequestBodyTooLargeError();
  }

  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > MAX_REQUEST_BYTES) {
        buffer.fill(0);
        throw new RequestBodyTooLargeError();
      }
      chunks.push(buffer);
    }
    if (total === 0) throw new InvalidRequestBodyError();
    const body = Buffer.concat(chunks, total);
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)) as unknown;
    } catch {
      throw new InvalidRequestBodyError();
    } finally {
      body.fill(0);
    }
  } finally {
    for (const chunk of chunks) chunk.fill(0);
  }
}

function clearSensitiveRequest(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  if ('subject' in value && value.subject && typeof value.subject === 'object' &&
      'reference' in value.subject && typeof value.subject.reference === 'string') {
    (value.subject as { reference: string }).reference = '';
  }
  if ('evidence' in value && Array.isArray(value.evidence)) {
    for (const item of value.evidence) {
      if (item && typeof item === 'object' && 'data' in item && typeof item.data === 'string') {
        (item as { data: string }).data = '';
      }
    }
  }
}

async function createVerification(
  request: IncomingMessage,
  response: ServerResponse,
  runtime: VerificationServerRuntime | undefined,
  productId: string,
  id: string,
  rateLimiter: StatelessTenantRateLimiter,
  concurrencyLimiter: StatelessTenantConcurrencyLimiter,
): Promise<void> {
  if (!runtime) {
    discardRequestBody(request);
    sendError(response, 503, 'verification_unavailable', 'Verification is not configured for this service instance.', id);
    return;
  }

  let identity;
  try {
    identity = await runtime.oidcValidator.validate(readBearerToken(request));
  } catch (error) {
    if (error instanceof OidcTokenInfrastructureError) {
      discardRequestBody(request);
      sendError(response, 503, 'authentication_unavailable', 'The authorization service is temporarily unavailable.', id);
      return;
    }
    if (error instanceof OidcTokenValidationError || error instanceof BearerTokenError) {
      discardRequestBody(request);
      response.setHeader('www-authenticate', 'Bearer realm="metadusk-identity"');
      sendError(response, 401, 'unauthorized', 'A valid bearer token is required.', id);
      return;
    }
    throw error;
  }

  let authorization;
  try {
    authorization = authorizeStatelessVerification(identity, productId);
  } catch (error) {
    if (error instanceof StatelessAuthorizationError) {
      discardRequestBody(request);
      sendError(response, 403, 'forbidden', 'The token is not authorized for this product or operation.', id);
      return;
    }
    throw error;
  }

  const distributedAbuseControl = runtime.distributedAbuseControl;
  if (process.env.NODE_ENV === 'production' && !distributedAbuseControl) {
    discardRequestBody(request);
    sendError(response, 503, 'distributed_abuse_control_unavailable', 'Verification is not configured for distributed abuse controls.', id);
    return;
  }

  const rateLimit = rateLimiter.consume(authorization.tenantId);
  if (!rateLimit.allowed) {
    response.setHeader('retry-after', String(rateLimit.retryAfterSeconds));
    sendError(response, 429, 'rate_limit_exceeded', 'The tenant request limit has been reached. Retry after the indicated interval.', id);
    request.resume();
    return;
  }

  let distributedLease: DistributedConcurrencyLease | undefined;
  if (distributedAbuseControl) {
    try {
      const decision = await distributedAbuseControl.consumeRequest(authorization.tenantId, productId);
      if (!decision || typeof decision.allowed !== 'boolean' ||
          !Number.isSafeInteger(decision.retryAfterSeconds) || decision.retryAfterSeconds < 0 ||
          decision.retryAfterSeconds > 3600) throw new Error('Invalid distributed rate-limit decision.');
      if (!decision.allowed) {
        response.setHeader('retry-after', String(Math.max(1, decision.retryAfterSeconds)));
        sendError(response, 429, 'distributed_rate_limit_exceeded', 'The tenant request limit has been reached. Retry after the indicated interval.', id);
        request.resume();
        return;
      }
      distributedLease = await distributedAbuseControl.acquireExecution(authorization.tenantId, productId);
      if (distributedLease && typeof distributedLease.release !== 'function') throw new Error('Invalid distributed concurrency lease.');
    } catch {
      discardRequestBody(request);
      sendError(response, 503, 'distributed_abuse_control_unavailable', 'Distributed abuse controls are temporarily unavailable.', id);
      return;
    }
    if (!distributedLease) {
      response.setHeader('retry-after', '1');
      sendError(response, 429, 'distributed_concurrency_limit_exceeded', 'The tenant or service concurrency limit has been reached. Retry shortly.', id);
      request.resume();
      return;
    }
  }

  const releaseConcurrency = concurrencyLimiter.acquire(authorization.tenantId);
  if (!releaseConcurrency) {
    response.setHeader('retry-after', '1');
    sendError(response, 429, 'concurrency_limit_exceeded', 'The tenant or service concurrency limit has been reached. Retry shortly.', id);
    request.resume();
    if (distributedLease) await distributedLease.release().catch(() => undefined);
    return;
  }

  const abortController = new AbortController();
  const abortOnRequest = () => abortController.abort();
  const abortOnResponseClose = () => { if (!response.writableEnded) abortController.abort(); };
  request.once('aborted', abortOnRequest);
  response.once('close', abortOnResponseClose);
  if (request.aborted || response.destroyed) abortController.abort();

  try {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      sendError(response, 413, 'request_too_large', 'The verification request exceeds the permitted size.', id);
      return;
    }
    if (error instanceof InvalidRequestBodyError) {
      sendError(response, 400, 'invalid_request', 'A valid JSON request with application/json content type is required.', id);
      return;
    }
    throw error;
  }

  try {
    const result = await executeStatelessVerification({
      tenantId: authorization.tenantId,
      productId,
      request: body as CreateVerificationRequest,
      registry: runtime.coverageRegistry,
      adapters: runtime.providerAdapters,
      ...(runtime.nativeVerificationStages ? { nativeVerificationStages: runtime.nativeVerificationStages } : {}),
      ...(runtime.nativeEngineQualifications ? { nativeEngineQualifications: runtime.nativeEngineQualifications } : {}),
      signal: abortController.signal,
    });
    sendJson(response, 200, { apiVersion: API_VERSION, verification: result, requestId: id });
  } catch (error) {
    if (error instanceof EvidenceParserUnavailableError) {
      sendError(response, 503, 'evidence_validation_unavailable', error.message, id);
      return;
    }
    if (error instanceof VerificationRequestValidationError) {
      sendError(response, 400, 'invalid_verification_request', error.message, id);
      return;
    }
    if (error instanceof CoverageUnavailableError) {
      sendError(response, 422, 'coverage_unavailable', 'The requested verification capability is not currently available.', id);
      return;
    }
    if (error instanceof ProviderEvidenceValidationError) {
      sendError(response, 400, 'invalid_evidence', error.message, id);
      return;
    }
    if (error instanceof ProviderExecutionError) {
      sendError(response, 502, 'provider_unavailable', 'The verification provider could not complete this check.', id);
      return;
    }
    throw error;
  } finally {
    clearSensitiveRequest(body);
  }
  } finally {
    request.removeListener('aborted', abortOnRequest);
    response.removeListener('close', abortOnResponseClose);
    releaseConcurrency();
    if (distributedLease) await distributedLease.release().catch(() => undefined);
  }
}

async function route(
  request: IncomingMessage,
  response: ServerResponse,
  runtime: VerificationServerRuntime | undefined,
  rateLimiter: StatelessTenantRateLimiter,
  concurrencyLimiter: StatelessTenantConcurrencyLimiter,
): Promise<void> {
  const id = requestId();
  const method = request.method ?? 'GET';
  const url = new URL(request.url ?? '/', 'http://localhost');

  const verificationMatch = /^\/v1\/products\/([a-z][a-z0-9-]{1,63})\/verifications$/.exec(url.pathname);
  if (verificationMatch) {
    if (method === 'POST') {
      await createVerification(request, response, runtime, verificationMatch[1]!, id, rateLimiter, concurrencyLimiter);
      return;
    }
    discardRequestBody(request);
    response.setHeader('allow', 'POST');
    sendJson(response, 405, { error: { code: 'method_not_allowed', message: 'Only POST is supported for verification requests.', requestId: id } });
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    discardRequestBody(request);
    response.setHeader('allow', 'GET, HEAD');
    sendJson(response, 405, { error: { code: 'method_not_allowed', message: 'Only read-only catalogue, health, and configured verification endpoints are available.', requestId: id } });
    return;
  }

  if (url.pathname === '/health/live') {
    sendJson(response, 200, { status: 'ok', service: 'metadusk-identity', requestId: id }, method === 'HEAD');
    return;
  }
  if (url.pathname === '/health/ready') {
    try {
      await loadCatalogue();
      sendJson(response, 200, { status: 'ready', checks: { productCatalogue: 'ok' }, verificationRuntime: runtime ? 'configured' : 'disabled', requestId: id }, method === 'HEAD');
    } catch {
      sendJson(response, 503, { status: 'not_ready', checks: { productCatalogue: 'unavailable' }, verificationRuntime: runtime ? 'configured' : 'disabled', requestId: id }, method === 'HEAD');
    }
    return;
  }
  if (url.pathname === '/health/verification-ready') {
    const liveRoutes = countReadyCoverageRoutes(runtime);
    const ready = Boolean(runtime && liveRoutes > 0);
    sendJson(response, ready ? 200 : 503, {
      status: ready ? 'ready' : 'not_ready',
      checks: { runtime: runtime ? 'configured' : 'disabled', approvedLiveRoutes: liveRoutes },
      requestId: id,
    }, method === 'HEAD');
    return;
  }
  if (url.pathname === '/v1/products') {
    try {
      const catalogue = await loadCatalogue();
      sendJson(response, 200, {
        apiVersion: API_VERSION,
        products: catalogue.products.map(({ id: productId, name, description, versions }) => ({
          id: productId, name, description,
          versions: versions.map(({ version, status }) => ({ version, status })),
        })),
        requestId: id,
      }, method === 'HEAD');
    } catch {
      sendJson(response, 503, { error: { code: 'catalogue_unavailable', message: 'Product catalogue is temporarily unavailable.', requestId: id } }, method === 'HEAD');
    }
    return;
  }

  const versionMatch = /^\/v1\/products\/([a-z][a-z0-9-]*)\/versions$/.exec(url.pathname);
  if (versionMatch) {
    try {
      const catalogue = await loadCatalogue();
      const product = catalogue.products.find((item) => item.id === versionMatch[1]);
      if (!product) {
        sendJson(response, 404, { error: { code: 'product_not_found', message: 'The requested product does not exist.', requestId: id } }, method === 'HEAD');
        return;
      }
      sendJson(response, 200, { apiVersion: API_VERSION, product: product.id, versions: product.versions, requestId: id }, method === 'HEAD');
    } catch {
      sendJson(response, 503, { error: { code: 'catalogue_unavailable', message: 'Product catalogue is temporarily unavailable.', requestId: id } }, method === 'HEAD');
    }
    return;
  }

  sendJson(response, 404, { error: { code: 'not_found', message: 'The requested endpoint does not exist.', requestId: id } }, method === 'HEAD');
}

export function createVerificationServer(runtime?: VerificationServerRuntime): Server {
  // Process-local mode is an explicit single-process topology declaration, not
  // a distributed quota/replay guarantee. Never silently select it in production.
  const abuseControlMode = runtime?.abuseControlMode ?? 'distributed';
  if (abuseControlMode !== 'distributed' && abuseControlMode !== 'process-local-single-instance') {
    throw new Error('METADUSK_ABUSE_CONTROL_MODE must be distributed or process-local-single-instance.');
  }
  if (runtime) validateCoverageRegistry(runtime.coverageRegistry);
  // Shared abuse controls are injected explicitly by reviewed composition code.
  // Never auto-enable the legacy Durable Object backend from environment secrets:
  // its durable operational records violate the current stateless architecture.
  const effectiveRuntime = runtime ? { ...runtime, abuseControlMode } : undefined;

  if (process.env.NODE_ENV === 'production' && effectiveRuntime?.nativeVerificationStages) {
    assertProductionEngineQualifications(
      effectiveRuntime.nativeVerificationStages,
      effectiveRuntime.nativeEngineQualifications ?? [],
    );
  }
  // An absent runtime intentionally leaves verification disabled while health
  // and catalogue endpoints remain available for safe image smoke tests.
  // createVerification() returns 503 before reading evidence in that state;
  // a configured production runtime without shared abuse controls also fails
  // closed at the request boundary.
  const rateLimiter = new StatelessTenantRateLimiter();
  const concurrencyLimiter = effectiveRuntime?.concurrencyLimiter ?? new StatelessTenantConcurrencyLimiter();
  const server = createNodeServer((request, response) => {
    void route(request, response, effectiveRuntime, rateLimiter, concurrencyLimiter).catch(() => {
      if (request.aborted || response.destroyed) return;
      discardRequestBody(request);
      if (!response.headersSent) {
        sendJson(response, 500, { error: { code: 'internal_error', message: 'An unexpected error occurred.', requestId: requestId() } }, request.method === 'HEAD');
      } else {
        response.destroy();
      }
    });
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 100;
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number.parseInt(process.env.PORT ?? '8080', 10);
  const host = process.env.HOST ?? '0.0.0.0';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.');
  const runtime = loadVerificationRuntimeFromEnv();
  const server = createVerificationServer(runtime);
  server.listen(port, host, () => process.stdout.write(`Metadusk Identity service listening on ${host}:${port}\\n`));
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
