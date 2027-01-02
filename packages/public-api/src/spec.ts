import {
  type CatalogProcedure,
  canonicalize,
  catalog,
  type ProcedureCatalog,
} from '@ts-pf/docs'
import {
  type OpenAPIDocument,
  type OpenAPIOptions,
  openapi,
} from '@ts-pf/openapi'
import { scopeOf } from './meta.js'

/** The codes of the two answers this package gives itself. */
export type PublicApiCodes = {
  /** 401: no token, or one that is not active. */
  unauthorized: string
  /** 403: the person did not allow the app this. Its data is `{ scope }`. */
  missingScope: string
}

export type PublicApiSpecOptions = {
  /** What people call the product, such as `Groupel`. */
  title: string
  /** The MCP server's name, such as `groupel`. The setup samples in the docs use it too. */
  name: string
  /** `MAJOR.MINOR` or `MAJOR.MINOR.PATCH`. MAJOR is also the path: `1.9` is served at `/v1`. */
  version: string
  /** What the API is for, in a sentence or two. How to call it is added. */
  description: string
  /**
   * Every scope there is, or each with what it allows, for the docs pages. A
   * procedure that names another one is refused.
   */
  scopes: readonly string[] | Readonly<Record<string, string>>
  /** Default `UNAUTHORIZED` and `MISSING_SCOPE`. */
  codes?: Partial<PublicApiCodes>
  /** More options for `openapi()`, over the defaults `{ profile: 'codegen', hoist: 'none' }`. */
  openapi?: Omit<OpenAPIOptions, 'info' | 'servers'>
}

/** A checked contract and what is published about it. */
export type PublicApiSpec<T = unknown> = {
  readonly contract: T
  readonly title: string
  readonly name: string
  readonly version: string
  readonly description: string
  readonly scopes: readonly string[]
  /** What a scope allows, for those given with a text. */
  readonly scopeTexts: Readonly<Record<string, string>>
  readonly codes: PublicApiCodes
  /** Where the procedures are served: `/v1`. */
  readonly prefix: string
  /** Every procedure that is not hidden. Commit it to compare a change with. */
  readonly catalog: ProcedureCatalog
  /** The OpenAPI document of the API served at `url`. Equal specs give equal bytes. */
  openapi(url: string): OpenAPIDocument
}

const SCOPE_TOKEN = /^[\x21\x23-\x5B\x5D-\x7E]+$/

/**
 * Reads a contract as a public API. Throws one error naming every procedure
 * that can't be part of it: no scope or an unknown one, no effect, no
 * description, or a stream.
 */
export function publicApiSpec<T>(
  contract: T,
  options: PublicApiSpecOptions,
): PublicApiSpec<T> {
  const major = /^(\d+)\.\d+(?:\.\d+)?$/.exec(options.version)?.[1]
  if (major === undefined) {
    throw new Error(
      `publicApiSpec(): version "${options.version}" is not MAJOR.MINOR`,
    )
  }
  const scopeTexts = isList(options.scopes) ? {} : { ...options.scopes }
  const scopes = Object.freeze(
    isList(options.scopes) ? [...options.scopes] : Object.keys(scopeTexts),
  )
  const badScope = scopes.find((scope) => !SCOPE_TOKEN.test(scope))
  if (badScope !== undefined) {
    throw new Error(`publicApiSpec(): "${badScope}" is not an OAuth scope`)
  }
  const prefix = `/v${major}`
  const codes: PublicApiCodes = {
    unauthorized: options.codes?.unauthorized ?? 'UNAUTHORIZED',
    missingScope: options.codes?.missingScope ?? 'MISSING_SCOPE',
  }
  assertPublishable(
    catalog(contract, { filter: () => true }).procedures,
    scopes,
  )
  const published = catalog(contract, { prefix })
  const publicCatalog: ProcedureCatalog = {
    ...published,
    procedures: published.procedures.map((procedure) =>
      withOwnErrors(procedure, codes),
    ),
  }
  return {
    contract,
    title: options.title,
    name: options.name,
    version: options.version,
    description: options.description,
    scopes,
    scopeTexts,
    codes,
    prefix,
    catalog: publicCatalog,
    openapi(url) {
      const document = openapi(publicCatalog, {
        profile: 'codegen',
        hoist: 'none',
        ...options.openapi,
        info: {
          title: `${options.title} API`,
          version: options.version,
          description: `${options.description} ${howToCall(codes)}`,
        },
        servers: [{ url }],
      })
      return canonicalize(withSecurity(document, publicCatalog))
    },
  }
}

/** `Array.isArray` does not narrow a readonly array. */
function isList(
  scopes: PublicApiSpecOptions['scopes'],
): scopes is readonly string[] {
  return Array.isArray(scopes)
}

function howToCall(codes: PublicApiCodes): string {
  return `Send \`Authorization: Bearer <access token>\` and a JSON body \`{"input": ...}\`. Every answer is an envelope: \`{ok: true, output}\` or \`{ok: false, error: {code, message, data?}}\`. Branch on \`error.code\` and keep a default branch, because codes may be added. A missing or inactive token answers 401 \`${codes.unauthorized}\`.`
}

function assertPublishable(
  procedures: readonly CatalogProcedure[],
  scopes: readonly string[],
): void {
  const problems = procedures.flatMap((procedure) => {
    const reasons: string[] = []
    const scope = scopeOf(procedure.meta)
    if (scope === undefined) reasons.push('no scope')
    else if (!scopes.includes(scope)) reasons.push(`unknown scope "${scope}"`)
    const mcp = procedure.meta.mcp as { effect?: unknown } | undefined
    if (mcp?.effect === undefined) reasons.push('no effect')
    if (!procedure.docs?.description?.trim()) reasons.push('no description')
    if (
      procedure.input?.kind === 'stream' ||
      procedure.output?.kind === 'stream'
    ) {
      reasons.push('a stream, which a public API does not serve')
    }
    return reasons.length > 0
      ? [`${procedure.path.join('.')} (${reasons.join(', ')})`]
      : []
  })
  if (problems.length > 0) {
    throw new Error(
      `publicApiSpec(): not ready to publish: ${problems.join('; ')}. Give each .meta(expose({ scope, effect, description })).`,
    )
  }
}

/**
 * The two answers every procedure can give, so the contract doesn't declare
 * them. They replace one it does declare: what is published is what is sent.
 */
function withOwnErrors(
  procedure: CatalogProcedure,
  codes: PublicApiCodes,
): CatalogProcedure {
  const own = [
    { code: codes.unauthorized, status: 401 },
    {
      code: codes.missingScope,
      status: 403,
      data: { kind: 'json' as const, jsonSchema: MISSING_SCOPE_DATA },
    },
  ]
  return {
    ...procedure,
    errors: [
      ...own,
      ...procedure.errors.filter(
        ({ code }) => !own.some((error) => error.code === code),
      ),
    ],
  }
}

const MISSING_SCOPE_DATA = {
  type: 'object',
  required: ['scope'],
  properties: { scope: { type: 'string' } },
}

/** The bearer scheme, and on each operation the scope its token needs. */
function withSecurity(
  document: OpenAPIDocument,
  { procedures }: ProcedureCatalog,
): OpenAPIDocument {
  const paths = { ...document.paths }
  for (const { href = '', meta } of procedures) {
    const item = paths[href]
    if (!item) continue
    const security = [{ accessToken: [scopeOf(meta)] }]
    paths[href] = { ...item, post: { ...item.post, security } } as typeof item
  }
  return {
    ...document,
    components: {
      ...document.components,
      securitySchemes: { accessToken: { type: 'http', scheme: 'bearer' } },
    },
    paths,
  } as OpenAPIDocument
}
