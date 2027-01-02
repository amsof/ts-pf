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
   * newer one answers.
   */
  path?: string
  /** More on the first page: limits, how to get an account. */
  sections?: readonly DocsSection[]
  /** Support, a privacy policy. */
  links?: readonly DocsLink[]
}

/** The documentation of an API served at `url`, by address. */
export function publicApiDocs(
  spec: PublicApiSpec,
  url: string,
  tools: readonly DocsTool[],
  { path, sections = [], links = [] }: PublicApiDocsOptions,
): ReadonlyMap<string, DocsPage> {
  return docsPages(spec.catalog, {
    title: `${spec.title} API ${spec.version}`,
    description: spec.description,
    ...(path !== undefined && { path }),
    url,
    requestHeaders: { authorization: 'Bearer <access token>' },
    sections: [accessSection(spec), ...sections],
    links: [
      ...(path === undefined
        ? [{ label: 'OpenAPI document', href: '/openapi.json' }]
        : []),
      ...links,
    ],
    mcp: {
      url: `${url}/mcp`,
      name: spec.name,
      text: 'The app then opens a sign-in, where you choose what it may do. It is shown only the tools you allowed.',
      tools,
    },
    factsOf,
  })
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
