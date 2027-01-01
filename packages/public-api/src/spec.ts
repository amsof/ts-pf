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
  /** The MCP server's name, such as `groupel`. */
  name: string
  /** `MAJOR.MINOR` or `MAJOR.MINOR.PATCH`. MAJOR is also the path: `1.9` is served at `/v1`. */
  version: string
  /** What the API is for, in a sentence or two. How to call it is added. */
  description: string
  /** Every scope there is. A procedure that names another one is refused. */
  scopes: readonly string[]
  /** Default `UNAUTHORIZED` and `MISSING_SCOPE`. */
  codes?: Partial<PublicApiCodes>
  /** Passed to `openapi()`. Default `{ profile: 'codegen', hoist: 'none' }`. */
  openapi?: Omit<OpenAPIOptions, 'info' | 'servers'>
}

/** A checked contract and what is published about it. */
export type PublicApiSpec<T = unknown> = {
  readonly contract: T
  readonly title: string
  readonly name: string
  readonly version: string
  readonly scopes: readonly string[]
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
  const scopes = Object.freeze([...options.scopes])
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
      withMissingScope(procedure, codes.missingScope),
    ),
  }
  return {
    contract,
    title: options.title,
    name: options.name,
    version: options.version,
    scopes,
    codes,
    prefix,
    catalog: publicCatalog,
    openapi(url) {
      const document = openapi(publicCatalog, {
        ...(options.openapi ?? { profile: 'codegen', hoist: 'none' }),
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

/** Every procedure can answer it, so the documents say so without the contract's help. */
function withMissingScope(
  procedure: CatalogProcedure,
  code: string,
): CatalogProcedure {
  if (procedure.errors.some((error) => error.code === code)) return procedure
  return {
    ...procedure,
    errors: [
      {
        code,
        status: 403,
        data: {
          kind: 'json',
          jsonSchema: {
            type: 'object',
            required: ['scope'],
            properties: { scope: { type: 'string' } },
          },
        },
      },
      ...procedure.errors,
    ],
  }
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
