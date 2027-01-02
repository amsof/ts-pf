import type { CatalogProcedure } from '@ts-pf/docs'
import {
  type DocsFacts,
  type DocsLink,
  type DocsPage,
  type DocsSection,
  type DocsTool,
  docsPages,
} from '@ts-pf/docs/pages'
import { scopeOf } from './meta.js'
import type { PublicApiSpec } from './spec.js'

/** What the documentation says beyond the contract. All of it is public. */
export type PublicApiDocsOptions = {
  /**
   * Where the pages are. Default `/docs`. Give an older version its own, such
   * as `/docs/v1`: its pages then don't link to `/openapi.json`, which the
   * newer one answers. If you serve its own document, name it in `openapi`.
   */
  path?: string
  /** Headings of the areas where the path says too little: `{ faqs: 'FAQs' }`. */
  areas?: Readonly<Record<string, string>>
  /** More on the first page: limits, how to get an account. */
  sections?: readonly DocsSection[]
  /** Support, a privacy policy. */
  links?: readonly DocsLink[]
  /** Where the OpenAPI document is. Default `/openapi.json`, unless you set `path`. */
  openapi?: string
}

/** The documentation of an API served at `url`, by address. */
export function publicApiDocs(
  spec: PublicApiSpec,
  url: string,
  tools: readonly DocsTool[],
  authorizationServers: readonly string[],
  {
    path,
    areas,
    sections = [],
    links = [],
    // At another path these are the pages of another version.
    openapi = path === undefined ? '/openapi.json' : undefined,
  }: PublicApiDocsOptions,
): ReadonlyMap<string, DocsPage> {
  return docsPages(spec.catalog, {
    title: `${spec.title} API ${spec.version}`,
    description: spec.description,
    ...(path !== undefined && { path }),
    ...(areas && { areas }),
    url,
    requestHeaders: { authorization: 'Bearer <access token>' },
    sections: [
      tokenSection(url, authorizationServers),
      accessSection(spec),
      ...sections,
    ],
    links,
    ...(openapi !== undefined && { openapi }),
    mcp: {
      url: `${url}/mcp`,
      name: spec.name,
      text: 'The app then opens a sign-in, where you choose what it may do. It is shown only the tools you allowed.',
      tools,
    },
    factsOf,
  })
}

/** What the resource metadata tells an app, in words. */
function tokenSection(url: string, servers: readonly string[]): DocsSection {
  return {
    title: 'Getting an access token',
    text: 'Your app gets one with OAuth: it sends the person to sign in, they choose what it may do, and it gets a token. Give your OAuth library these, and ask for the permissions below as scopes.',
    items: [
      ...servers.map((server) => ({
        name: server,
        text: `The authorization server, which gives out the tokens. What it supports, and how to register an app, is usually at \`${serverMetadataUrl(server)}\`.`,
      })),
      {
        name: `${url}/mcp`,
        text: 'The resource the token is for. One token works for every call here and for the MCP tools.',
      },
    ],
  }
}

/** RFC 8414: a path of the issuer goes after the well-known one. */
function serverMetadataUrl(issuer: string): string {
  if (!URL.canParse(issuer)) {
    throw new Error(
      `createPublicApi(): authorizationServers: "${issuer}" is not a URL`,
    )
  }
  const { origin, pathname } = new URL(issuer)
  return `${origin}/.well-known/oauth-authorization-server${pathname.replace(/\/$/, '')}`
}

function accessSection({
  scopes,
  scopeTexts,
  codes,
}: PublicApiSpec): DocsSection {
  return {
    title: 'Permissions',
    text: `An access token stands for a person and carries the permissions they gave your app. Each call needs one. A token that is missing or no longer active gives a 401 \`${codes.unauthorized}\`; one without the permission gives a 403 \`${codes.missingScope}\` that names it.`,
    items: scopes.map((name) => {
      const text = scopeTexts[name]
      return text === undefined ? { name } : { name, text }
    }),
  }
}

/** What `expose()` put in the procedure's meta. */
function factsOf({ meta }: CatalogProcedure): DocsFacts {
  const { effect, retryKey } = meta.mcp as Pick<
    DocsFacts,
    'effect' | 'retryKey'
  >
  const permission = scopeOf(meta)
  return {
    ...(effect && { effect }),
    ...(retryKey && { retryKey }),
    ...(permission && { permission }),
  }
}
