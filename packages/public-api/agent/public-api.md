# @ts-pf/public-api

A contract as a public API, for outside developers and AI apps: `POST /v<MAJOR>/<path>` and `/mcp` behind the same bearer tokens, with `/openapi.json`, the RFC 9728 metadata and, with `docs: {}`, documentation pages. One Fetch handler. It checks scopes; it gives out no tokens.

Install: `npm i @ts-pf/public-api @modelcontextprotocol/server` (peer **>=2.3.0 <3**, a single copy in the app).

## Do

Contract files import only `@ts-pf/public-api/meta` (no dependencies). `expose()` replaces `docs()` and `mcp()` on a procedure.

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
        effect: 'read',
        description: 'The books on the shelf.',
      }),
    ),
  }),
})
```

```ts
import {
  type Credential,
  createPublicApi,
  publicApiSpec,
} from '@ts-pf/public-api'
import { createImplementer } from '@ts-pf/server'
import { contract } from './contract.js'

export const spec = publicApiSpec(contract, {
  title: 'Shelf',
  name: 'shelf',
  version: '1.0',
  description: 'Read the shelf, as the person who signed in.',
  scopes: ['books:read'],
})

type Ctx = { credential: Credential & { userId: string } }
const impl = createImplementer(contract).$context<Ctx>()
const app = impl.router({
  books: {
    list: impl.books.list.handler(({ context }) => ({
      items: titlesOf(context.credential.userId),
    })),
  },
})

export const api = createPublicApi(app, {
  spec,
  url: 'https://connect.example.com', // an origin, no path
  verifyToken: (token) => tokens.verify(token), // the credential, or null
  // context: ({ credential, request }) => ({ db }), when Ctx has more than `credential`
})
// null = not its address: hand the same request to the OAuth server, then 404
```

- `publicApiSpec` throws at start, naming every procedure without a known scope, an `effect` or a `description`, and every stream.
- `verifyToken` returns `null` for an inactive token **and for one given out for another address**: the resource (audience) is `<url>/mcp` for both doors (`@hexok/oauth-server` takes it as `resource`); it throws when it can't tell (500, so the app keeps its token).
- The scope check runs in both doors by itself. Don't declare its error: the catalog and OpenAPI list `UNAUTHORIZED` (401) and `MISSING_SCOPE` (403, `data: { scope }`) on every procedure. Rename with `codes: { unauthorized, missingScope }`.
- `/mcp` has a tool per procedure and lists the ones the token's scopes allow. Shape them with `mcp: { toolset, instructions }`; build `toolset` with `createToolkit(contract).$context<Ctx>()` from `@ts-pf/mcp` and keep `$coverage`.
- Documentation: `docs: {}` in `createPublicApi` serves `/docs` (HTML), the same pages with `.md`, a `.md` page per call, and `/llms.txt`, all without a token; `docs: { path?, areas?, sections?, links?, openapi? }` adds to it (`areas: { faqs: 'FAQs' }` sets an area's heading). How to get a token is in there already, from `authorizationServers`: don't write it as a section. Never write these pages by hand. Each call shows a `curl` and an answer made from the schemas: give fields `examples` where a filler such as `"string"` says too little, and run `auditSamples(contract)` from `@ts-pf/docs/pages` in a test. Give each procedure a `title` in `expose()` (the heading, and the tool's title) and each scope a text: `scopes: { 'books:read': 'See your books' }`. Opt-in because it publishes the tools' texts; `hidden` procedures and tools with their own `.visible()` stay out. An older MAJOR served beside it takes `docs: { path: '/docs/v1' }`, plus `openapi: '/openapi-v1.json'` if your app serves `spec.openapi(url)` there (never under `/v1/`: those addresses need a token). MCP and `/openapi.json` are at the top of every page already: don't add them to `links`.
- Limits, plan levels and other policy: your own meta key beside `expose()`, read in `.use()` middleware (inside the scope check). `interceptors` go around it.
- A call that adds or sends something can arrive twice. Take a required id, answer a known one with what it made before (looked up among the caller's own; refuse someone else's), and name it: `expose({ …, retryKey: 'id' })`. Then `audit([toolset])` (`@ts-pf/mcp`) in a test fails if a procedure's tool hides it; with no toolset of your own, audit `tk.$toolset({ tools: all(tk) })` ([`@ts-pf/mcp`](../../mcp/agent/mcp.md)).
- Refused tokens reach `verifyToken` without a limit. Count 401s per address around `api.fetch`, only for `/mcp` and `/v1/…` requests with an `authorization` header (never the OAuth server's own addresses), and high (about 1,200 a minute): AI apps share addresses. README, "Extending".
- Outputs are always validated, so an undeclared field is stripped and a wrong one is a 500. `context.resHeaders` is there on `/v1` only: check before you set a header.
- `onError(error, { request, path, tool? })` gets the errors of both doors (not a refused token); filter with `isUnexpectedError` from `@ts-pf/protocol`.
- Commit `spec.catalog` and `spec.openapi(url)` and test that they are current; files outside the package must be in that test task's cache inputs (Turborepo `inputs`). Compare with `diffCatalog` from `@ts-pf/codegen`. Breaking = MAJOR = a new path; serve the old spec beside it.

## API

- `@ts-pf/public-api/meta`: `expose`, `scopeOf(meta)`, `ACCESS_KEY` (`'access'`).
- `@ts-pf/public-api`: `publicApiSpec`, `createPublicApi`; types `Credential`, `VerifyToken`, `PublicApi`, `PublicApiContext`, `PublicApiErrorInfo`, `PublicApiOptions`, `PublicApiMcpOptions`, `PublicApiDocsOptions`, `PublicApiSpec`, `PublicApiSpecOptions`, `PublicApiCodes`.

## Do not

- Check scopes again in middleware, or treat the tool list as the check.
- Treat a scope as what the person may do. It is what they allowed the app; handlers still check the person.
- Use it for your own web or mobile app: those take a `FetchHandler` and their own contract.
- Import `@ts-pf/public-api` in browser code or contract files (`./meta` is fine).
