# @ts-pf/public-api

Opt-in public API from a ts-pf contract, for people outside your company and the AI apps they use. One contract behind two doors, as one Fetch handler:

| Address                                                           | For                                                                 |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| `POST /v1/<path>`                                                 | Developers: the contract as JSON over HTTP                          |
| `/mcp`                                                            | Claude, ChatGPT and other MCP clients: the same procedures as tools |
| `GET /openapi.json`                                               | The OpenAPI document                                                |
| `GET /docs`, `GET /llms.txt` | Documentation for people and for AI apps, [when you ask for it](#documentation) |
| `GET /.well-known/oauth-protected-resource` (and `/mcp` after it) | Where an app gets a token (RFC 9728)                                |

Both doors take the same bearer tokens, and every call is checked against the scopes its token carries. Who gives out the tokens is yours: this package only asks `verifyToken`.

Agent docs: [`agent/public-api.md`](agent/public-api.md) (ships in the package: `node_modules/@ts-pf/public-api/agent/public-api.md`).

```sh
npm i @ts-pf/public-api @modelcontextprotocol/server
```

Peer `@modelcontextprotocol/server` **>=2.3.0 <3**: keep one copy of it in the app.

## Use it

Say what each procedure needs and does. `expose()` is `docs()`, `mcp()` and the scope in one, and imports nothing, so it is safe in contract files.

```ts
// contract.ts
import { procedure, router } from '@ts-pf/contract'
import { expose } from '@ts-pf/public-api/meta'
import { z } from 'zod'

export const contract = router({
  books: router({
    list: procedure.output(z.object({ items: z.array(z.string()) })).meta(
      expose({
        scope: 'books:read',
        effect: 'read', // or 'write' (only adds), or 'destructive' (changes what is there)
        description: 'The books on the shelf.',
      }),
    ),
  }),
})
```

Describe the API. This throws when the process starts, naming every procedure without a known scope, an effect or a description.

```ts
// spec.ts
import { publicApiSpec } from '@ts-pf/public-api'
import { contract } from './contract.js'

export const spec = publicApiSpec(contract, {
  title: 'Shelf',
  name: 'shelf',
  version: '1.0', // MAJOR is the path: /v1
  description: 'Read the shelf, as the person who signed in.',
  scopes: ['books:read'],
})
```

Implement and serve it. `context.credential` is what `verifyToken` returned.

```ts
import { type Credential, createPublicApi } from '@ts-pf/public-api'
import { createImplementer } from '@ts-pf/server'
import { contract } from './contract.js'
import { spec } from './spec.js'

type Person = Credential & { userId: string }
type Ctx = { credential: Person }

const impl = createImplementer(contract).$context<Ctx>()
const app = impl.router({
  books: {
    list: impl.books.list.handler(({ context }) => ({
      items: titlesOf(context.credential.userId),
    })),
  },
})

const api = createPublicApi(app, {
  spec,
  url: 'https://connect.example.com',
  verifyToken: (token) => tokens.verify(token), // Person, or null
})

export const fetch = async (request: Request) =>
  (await api.fetch(request)) ?? new Response('Not Found', { status: 404 })
```

When the handlers need more than the credential, add it to `Ctx` and give `context: ({ credential, request }) => ({ db })`; the type check asks for it.

`fetch` answers `null` for an address it does not serve, with the request unread, so your OAuth server or anything else can take it next.

## Tokens

`verifyToken(token)` returns a `Credential` (`{ scopes, clientId?, expiresAt? }` and whatever your handlers need), or `null`.

- Return `null` for a token that is not active, **and for one given out for another address**: a token for this API has the resource (audience) `<url>/mcp`, whichever door it is used at. This package can't see it, so your verifier compares it.
- Throw when you can't tell, for example when the database is away. The answer is then a 500. An app that hears 401 throws its token away.
- It runs before the body is read, so a stranger learns nothing, not even which procedures exist.

`@hexok/oauth-server`'s access tokens fit as they are: give its server the `resource` `<url>/mcp`, and it checks that too. When another server gives out the tokens, name it in `authorizationServers`.

## Scopes

A procedure needs exactly one scope. The package checks it in both doors, around the call, so an app can't forget to:

- `/v1` answers 403 `MISSING_SCOPE` with `data: { scope }`. The documents list it for every procedure, with the 401, so a contract doesn't declare them.
- `/mcp` lists only the tools the person allowed. A `$tool` of your own has no procedure and is always listed (unless its own `.visible()` says no); each call it makes is checked.
- A `hidden` procedure is in no document and no tool list. Calling it still works, with its scope.

A scope says what the person allowed the _app_. What the _person_ may do is still your handlers' job.

## Documentation

`docs: {}` in `createPublicApi` serves documentation made from the spec and the tools, with no page to write:

```ts no-check
const api = createPublicApi(app, {
  spec,
  url: 'https://connect.example.com',
  verifyToken,
  docs: {
    sections: [{ title: 'Limits', text: 'Up to 600 calls a minute.' }],
    links: [{ label: 'Support', href: 'mailto:help@example.com' }],
  },
})
```

- `/docs` says how to make a call, where to get a token (from `authorizationServers`), what each permission allows and which errors every call can give. `/docs/api/<area>` has each call with a `curl` command and a sample answer to copy, its permission, fields, errors and MCP tool. `/docs/mcp` says how to connect an AI app, with setup to copy, and lists the tools.
- Every page is also markdown at the same address plus `.md`, and each call has a markdown page of its own. `/llms.txt` leads an AI app to the call it needs in two or three files.
- The MCP page and `/openapi.json` are linked at the top of every page and of `/llms.txt`. With a `path` of your own there is no OpenAPI link, unless you serve the document of that version yourself (from `spec.openapi(url)`, and not under `/v1/`, where every address needs a token) and name it: `docs: { path: '/docs/v1', openapi: '/openapi-v1.json' }`.
- Give each procedure a `title` in `expose()`. It is the heading here, and the name an AI app shows for the tool.
- Give `scopes` in the spec as `{ 'books:read': 'See the books on your shelf' }` to explain them.
- It is off by default because it is open to everybody: it shows each tool's texts, which otherwise only a connected app sees. A `hidden` procedure is not in it, nor is a tool with its own `.visible()`.
- Samples are made from your schemas. Give a field `examples` or a default to choose its value there, and run [`auditSamples(contract)`](../docs/README.md#docs-pages) in a test to find requests your own rules would refuse.
- An area's heading is its path segment. Where that reads badly, set it: `docs: { areas: { faqs: 'FAQs' } }`.
- The pages run one script of their own, for the copy buttons, and load nothing from elsewhere, so they can share the address with your sign-in. For a console to try calls in, point Scalar or Swagger UI at `/openapi.json`, from another address.

How the pages look and what they print: [`@ts-pf/docs`, "Docs pages"](../docs/README.md#docs-pages).

## Calls that arrive twice

A caller that lost the answer sends the call again, over either door. Give a procedure that adds or sends something a required id in its input, have the handler answer a known id with what it made before (looked up among the caller's own; refuse one that is someone else's), and name the field: `expose({ …, effect: 'write', retryKey: 'id' })`. Run `audit([toolset])` from `@ts-pf/mcp` in a test: it fails when a procedure's tool hides that field from the model. Without a toolset of your own, audit the same default tools: `audit([tk.$toolset({ tools: all(tk) })])`, with `tk = createToolkit(contract)`. Composite tools are not checked. Why, and what to do when a model can't make the id: [`@ts-pf/mcp`, "Calls that arrive twice"](../mcp/README.md#calls-that-arrive-twice).

## Answers

Every output is checked against the contract, in both doors: a field it does not name is left out, and an answer that breaks it is a 500 that `onError` gets. On `/v1`, `context.resHeaders` (`ResponseHeadersPlugin`) sets a response header, such as `Retry-After`; over `/mcp` there is none.

## Extending

- **More policy per procedure** (a daily limit, a plan level): add your own meta key next to `expose()` and read it in `.use()` middleware. Wrap both in a function of your own, so none can be forgotten:

```ts
import { procedure } from '@ts-pf/contract'
import { expose } from '@ts-pf/public-api/meta'

type Scope = 'books:read' | 'books:write'

export const call = (options: {
  scope: Scope
  effect: 'read' | 'write'
  description: string
  retryKey?: string
  sends?: 'message'
}) =>
  procedure.errors({ RATE_LIMITED: { status: 429 } }).meta({
    ...expose({
      scope: options.scope,
      effect: options.effect,
      description: options.description,
      ...(options.retryKey && { retryKey: options.retryKey }),
    }),
    sends: options.sends,
  })
```

- **Refused tokens**: every unknown token reaches `verifyToken`, and so your database. Limit them per address around `fetch`, which needs a store and so is yours:

```ts
import type { PublicApi } from '@ts-pf/public-api'

declare const api: PublicApi
declare const refused: {
  isFull(address: string): Promise<boolean>
  count(address: string): Promise<void>
}

export async function limited(request: Request, address: string) {
  const { pathname } = new URL(request.url)
  const isCall = pathname === '/mcp' || pathname.startsWith('/v1/')
  // No token: a 401 that looks nothing up, and how an AI app finds the sign-in.
  if (!isCall || !request.headers.has('authorization')) return api.fetch(request)
  if (await refused.isFull(address)) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'retry-after': '60' },
    })
  }
  const response = await api.fetch(request)
  if (response?.status === 401) await refused.count(address)
  return response
}
```

Set it high, such as 1,200 a minute. Claude and ChatGPT call for many people from a few addresses, an expired token is refused too, and a full window holds back the good tokens of that address. Limit only these two addresses: the sign-in must stay open, or an app can't renew the token that was refused. A 401 error of your own in the contract would be counted too, so don't declare one.

- **Around every call** of both doors: `interceptors` (retries, tracing), outside the scope check. Middleware (`.use()`) runs inside it.
- **Tools that differ from the procedures**: pass `mcp: { toolset }`, built with [`@ts-pf/mcp`](../mcp/README.md) (`createToolkit(contract).$context<Ctx>()`): better texts, hosts, injected values, tools of your own. Keep `$coverage` so that a new procedure fails the type check until it has a tool.
- **Your own error codes**: `codes: { unauthorized, missingScope }` in the spec.
- **OpenAPI**: `openapi` in the spec takes every option of [`openapi()`](../openapi/README.md) but `info` and `servers`, over the defaults `profile: 'codegen'` and `hoist: 'none'`.
- **CORS, headers, logs**: `fetch` is a plain function; wrap it.

## Changing the contract

Commit `spec.catalog` and `spec.openapi(url)` to a file, and fail a test when they are stale. Keep the files in the package that tests them. If they are elsewhere, name them in that test's cache inputs (Turborepo: `"inputs": ["$TURBO_DEFAULT$", "$TURBO_ROOT$/docs/api/**"]`), or a change to the files alone gets a cached pass. `diffCatalog` from [`@ts-pf/codegen`](../codegen/README.md) tells a breaking change from a safe one: raise MINOR for a safe change and MAJOR for a breaking one. A new MAJOR moves the path, so serve the old one beside it with a second `createPublicApi` until nobody calls it. Ask the new one first, and give the old one's docs their own address: `docs: { path: '/docs/v1' }`. Pages at an address of your own don't link to `/openapi.json`, because the new API answers it; add one to `links` if yours is right. `/mcp` has no version: an app reads the tools again each time it connects.

## API

- `@ts-pf/public-api/meta`
  - `expose({ scope, effect, description, title?, summary?, tags?, deprecated?, hidden?, retryKey?, aliases? })` → meta for `.meta()`.
  - `scopeOf(meta)` → the scope, or `undefined`. `ACCESS_KEY` is its meta key, `'access'`.
- `@ts-pf/public-api`
  - `publicApiSpec(contract, { title, name, version, description, scopes, codes?, openapi? })` → `PublicApiSpec`: `{ contract, title, name, version, description, scopes, scopeTexts, codes, prefix, catalog, openapi(url) }`. `scopes` is a list, or an object of each scope with what it allows. Streams are refused: a public API answers with JSON.
  - `createPublicApi(app, { spec, url, verifyToken, context, authorizationServers?, interceptors?, onError?, maxBodySize?, mcp?, docs? })` → `{ fetch(request): Promise<Response | null> }`.
    - `context({ credential, request })`: the rest of the handlers' context, once per call. Required when there is any.
    - `onError(error, { request, path, tool? })`: every error behind a failed call, and a throw from `verifyToken` or a tool's `.visible()` (`path` is then empty). A refused token is not reported. Without it the unexpected ones go to `console.error`; keep that filter with `isUnexpectedError` from `@ts-pf/protocol`.
    - `maxBodySize`: bytes, default 1 MiB.
    - `mcp`: `{ toolset?, instructions?, search?, maxResultChars? }`.
    - `docs`: `{ path?, areas?, sections?, links? }`. Without it there is no documentation.
  - Types: `Credential`, `VerifyToken`, `PublicApi`, `PublicApiContext`, `PublicApiErrorInfo`, `PublicApiOptions`, `PublicApiMcpOptions`, `PublicApiDocsOptions`, `PublicApiSpec`, `PublicApiSpecOptions`, `PublicApiCodes`.
