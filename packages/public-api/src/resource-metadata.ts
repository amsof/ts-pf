import type { PublicApiSpec } from './spec.js'

const WELL_KNOWN = '/.well-known/oauth-protected-resource'

/** Tells an app which server gives out tokens for `/mcp`, and what they can allow (RFC 9728). */
export function resourceMetadata(
  spec: PublicApiSpec,
  url: string,
  authorizationServers: readonly string[],
) {
  const document = {
    resource: `${url}/mcp`,
    authorization_servers: authorizationServers,
    scopes_supported: spec.scopes,
    bearer_methods_supported: ['header'],
    resource_name: spec.title,
  }
  return {
    /** Where an app without a token is told to look. */
    url: `${url}${WELL_KNOWN}/mcp`,
    matches: (pathname: string) =>
      pathname === `${WELL_KNOWN}/mcp` || pathname === WELL_KNOWN,
    respond: () =>
      Response.json(document, {
        headers: { 'access-control-allow-origin': '*' },
      }),
  }
}
