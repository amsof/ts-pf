import {
  bearerAuthChallengeResponse,
  createMcpHandler,
  OAuthError,
  OAuthErrorCode,
} from '@modelcontextprotocol/server'
import { PROTOCOL_HEADER } from '@ts-pf/http'
import {
  all,
  bindTools,
  createToolkit,
  describeTools,
  type McpCallInfo,
  type SearchFactory,
  type Toolset,
} from '@ts-pf/mcp'
import { createMcpFactory } from '@ts-pf/mcp/sdk'
import { defined, PROTOCOL_VERSION } from '@ts-pf/protocol'
import type { CallInterceptor, ImplementedRouter } from '@ts-pf/server'
import {
  FetchHandler,
  RequestLimitPlugin,
  ResponseHeadersPlugin,
} from '@ts-pf/server-http'
import {
  bearerCredential,
  type Credential,
  type VerifyToken,
} from './credential.js'
import { type PublicApiDocsOptions, publicApiDocs } from './docs.js'
import { enforceScope } from './enforce-scope.js'
import { scopeOf } from './meta.js'
import { resourceMetadata } from './resource-metadata.js'
import type { PublicApiSpec } from './spec.js'

type MaybePromise<T> = T | Promise<T>

/** What a public API's handlers always have. Your `$context` type extends it. */
export type PublicApiContext<C extends Credential = Credential> = {
  readonly credential: C
}

/** How `/mcp` differs from a tool per procedure. */
export type PublicApiMcpOptions<T, Ctx> = {
  /** From `createToolkit(contract).$context<Ctx>().$toolset()`. Default: a tool for every procedure. */
  toolset?: Toolset<T, Ctx, string>
  /** What a connected model reads once, before it picks a tool. */
  instructions?: string
  /** How a tool host ranks a query. */
  search?: SearchFactory
  /** Where a text result is cut. Default 25,000. */
  maxResultChars?: number
}

type ContextOption<Ctx extends PublicApiContext> =
  {} extends Omit<Ctx, 'credential'>
    ? { context?: ContextFactory<Ctx> }
    : { context: ContextFactory<Ctx> }

/** The rest of the handlers' context; `credential` is added. Runs once per call. */
type ContextFactory<Ctx extends PublicApiContext> = (call: {
  credential: Ctx['credential']
  request: Request
}) => MaybePromise<Omit<Ctx, 'credential'>>

export type PublicApiErrorInfo = {
  readonly request: Request
  /** The procedure, such as `['books', 'list']`. Empty when it was none. */
  readonly path: readonly string[]
  /** The tool, for a call over `/mcp`. */
  readonly tool?: string
}

export type PublicApiOptions<T, Ctx extends PublicApiContext> = {
  /** From `publicApiSpec(contract, …)`. */
  spec: PublicApiSpec<T>
  /** The origin it is served at, such as `https://connect.example.com`. */
  url: string
  verifyToken: VerifyToken<Ctx['credential']>
  /** The servers that give out its tokens. Default: this origin. */
  authorizationServers?: readonly string[]
  /** Around every call of both doors, `[0]` outermost, outside the scope check. */
  interceptors?: readonly CallInterceptor[]
  /**
   * Every error behind a failed call, and a throw from `verifyToken` or a
   * tool's `.visible()`. A refused token is not one. Without it the unexpected
   * ones go to `console.error`: keep that filter with `isUnexpectedError`.
   */
  onError?: (error: unknown, info: PublicApiErrorInfo) => void
  /** In bytes, for both doors. Default 1 MiB. */
  maxBodySize?: number
  mcp?: PublicApiMcpOptions<T, Ctx>
  /**
   * Serves the documentation: HTML at `/docs`, the same pages as markdown, and
   * `/llms.txt`. Off without it, because it shows the tools to everybody.
   */
  docs?: PublicApiDocsOptions
} & ContextOption<Ctx>

export type PublicApi = {
  /** `null` for an address it does not serve, with the request unread. */
  fetch(request: Request): Promise<Response | null>
}

/** Strangers get what the contract says, and nothing a handler added to it. */
const validation = { output: true } as const

type Session = { credential: Credential; request: Request }

/**
 * One contract behind two doors, as one Fetch handler: `/v1/<path>` for
 * developers and `/mcp` for AI apps, with `/openapi.json` and the metadata
 * that tells an app where to get a token, and documentation if asked. Both doors take the same bearer
 * tokens, and every call is checked against the scopes its token carries.
 */
export function createPublicApi<T, Ctx extends PublicApiContext>(
  app: ImplementedRouter<T, Ctx>,
  options: PublicApiOptions<NoInfer<T>, NoInfer<Ctx>>,
): PublicApi {
  const { spec, url, verifyToken, onError } = options
  if (new URL(url).origin !== url) {
    throw new Error(`createPublicApi(): url "${url}" is not an origin`)
  }
  const maxBodySize = options.maxBodySize ?? 1024 * 1024
  const authorizationServers = options.authorizationServers ?? [url]
  const metadata = resourceMetadata(spec, url, authorizationServers)
  const interceptors = [
    ...(options.interceptors ?? []),
    enforceScope(spec.codes.missingScope),
  ]
  const contextOf = async ({ credential, request }: Session) =>
    ({
      ...(await options.context?.({ credential, request })),
      credential,
    }) as unknown as Ctx

  /** For a throw outside any call, which neither door reports itself. */
  const report = (where: string, error: unknown, request: Request) => {
    if (onError) onError(error, { request, path: [] })
    else console.error(`[ts-pf/public-api] Error in ${where}:`, error)
  }

  const calls = new FetchHandler<Ctx>(
    app,
    defined({
      interceptors,
      validation,
      plugins: [
        new RequestLimitPlugin({ maxBodySize }),
        new ResponseHeadersPlugin(),
      ],
      onError:
        onError &&
        ((error: unknown, { request, path }: PublicApiErrorInfo) =>
          onError(error, { request, path })),
    }),
  )
  const mcp = options.mcp ?? {}
  const toolset = mcp.toolset ?? everyProcedure<T, Ctx>(spec.contract)
  const buildServer = createMcpFactory(
    bindTools(toolset, {
      app,
      interceptors,
      validation,
      context: (info) => contextOf(sessionOf(info)),
      visible: isAllowed,
      ...defined({
        search: mcp.search,
        maxResultChars: mcp.maxResultChars,
        onError:
          onError &&
          ((error: unknown, info: McpCallInfo) =>
            onError(error, {
              request: sessionOf(info).request,
              path: info.tool?.path ? info.tool.path.split('.') : [],
              ...defined({ tool: info.tool?.name }),
            })),
      }),
    }),
    defined({
      name: spec.name,
      version: spec.version,
      instructions: mcp.instructions,
    }),
  )
  const tools = createMcpHandler(
    async (caller) => {
      try {
        return await buildServer(caller)
      } catch (error) {
        // The SDK answers 500 and tells nobody.
        report('listing the tools', error, sessionOf(caller).request)
        throw error
      }
    },
    { maxRequestBodySize: maxBodySize },
  )
  const document = spec.openapi(url)
  const docs =
    options.docs &&
    publicApiDocs(
      spec,
      url,
      describeTools(toolset),
      authorizationServers,
      options.docs,
    )

  /** Runs before the body is read: a stranger learns nothing, not even a 404. */
  const authenticate = async (request: Request) => {
    try {
      return await bearerCredential(request, verifyToken)
    } catch (error) {
      report('verifyToken', error, request)
      return 'failed' as const
    }
  }

  const serveCall = async (request: Request): Promise<Response> => {
    const session = await authenticate(request)
    if (session === null) {
      return failure(401, spec.codes.unauthorized, unauthorizedMessage, {
        'www-authenticate': `Bearer resource_metadata="${metadata.url}"`,
      })
    }
    if (session === 'failed') {
      return failure(500, 'INTERNAL', 'Internal server error')
    }
    const { credential } = session
    const result = await calls.handle(request, {
      prefix: spec.prefix,
      context: () => contextOf({ credential, request }),
    })
    return result.response ?? new Response('Not Found', { status: 404 })
  }

  const serveTools = async (request: Request): Promise<Response> => {
    const session = await authenticate(request)
    if (session === null || session === 'failed') {
      return bearerAuthChallengeResponse(
        session === null
          ? new OAuthError(OAuthErrorCode.InvalidToken, unauthorizedMessage)
          : new OAuthError(OAuthErrorCode.ServerError, 'Internal server error'),
        { resourceMetadataUrl: metadata.url },
      )
    }
    const { token, credential } = session
    return tools.fetch(request, {
      authInfo: {
        token,
        clientId: credential.clientId ?? '',
        scopes: [...credential.scopes],
        extra: { credential, request } satisfies Session,
      },
    })
  }

  return {
    async fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === '/mcp') return serveTools(request)
      if (pathname.startsWith(`${spec.prefix}/`)) return serveCall(request)
      if (request.method !== 'GET') return null
      if (pathname === '/openapi.json') return Response.json(document)
      const page = docs?.get(pathname)
      if (page) return new Response(page.body, { headers: page.headers })
      return metadata.matches(pathname) ? metadata.respond() : null
    },
  }
}

const unauthorizedMessage =
  'Send an active access token as `Authorization: Bearer`'

/** Set by `serveTools`, the only way in. */
function sessionOf(info: Pick<McpCallInfo, 'authInfo'>): Session {
  return info.authInfo?.extra as Session
}

/**
 * Whether the person allowed the app what this tool needs. It only shortens
 * the list an app reads: `enforceScope` is what refuses a call. A `$tool` of
 * your own has no procedure, so it is listed, and each call it makes is checked.
 */
function isAllowed({ tool, authInfo }: McpCallInfo): boolean {
  if (!tool || tool.path === '') return true
  const scope = scopeOf(tool.meta)
  return scope !== undefined && (authInfo?.scopes ?? []).includes(scope)
}

function everyProcedure<T, Ctx>(contract: T): Toolset<T, Ctx, string> {
  const toolkit = createToolkit(contract as object)
  return toolkit.$toolset({
    tools: all(toolkit as never),
  }) as unknown as Toolset<T, Ctx, string>
}

/** A ts-pf failure envelope, for an answer given before any handler runs. */
function failure(
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { ok: false, error: { code, message } },
    { status, headers: { ...headers, [PROTOCOL_HEADER]: PROTOCOL_VERSION } },
  )
}
