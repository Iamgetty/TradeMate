/** Scopes implemented by the current Metadusk Identity HTTP API. Add a scope only with its route and tests. */
export const SUPPORTED_API_KEY_SCOPES = Object.freeze([
  'verification:create',
] as const);

export type SupportedApiKeyScope = typeof SUPPORTED_API_KEY_SCOPES[number];

export function isSupportedApiKeyScope(scope: string): scope is SupportedApiKeyScope {
  return (SUPPORTED_API_KEY_SCOPES as readonly string[]).includes(scope);
}
