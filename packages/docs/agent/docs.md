# @ts-pf/docs

Opt-in procedure catalog from a **contract**. Does not serve HTTP.

Install: `npm i @ts-pf/docs`

## Do

```ts
import { procedure } from '@ts-pf/contract'
import { docs, catalog } from '@ts-pf/docs'

procedure.meta(docs({ description: 'Find a planet by id' }))
procedure.meta(docs('Find a planet by id')) // same: a string is the description
const spec = catalog(contract, { prefix: '/rpc' })
catalog(contract, { requireDescription: true }) // throws, listing undocumented keys
```

Serve JSON in userland, outside the RPC prefix:

```ts no-check
if (url.pathname === '/catalog.json') {
  return Response.json(catalog(contract, { prefix: '/rpc' }))
}
```

`docs.hidden: true` omits the procedure unless `filter: () => true`. `requireDescription: true` (default `false`) throws an `Error` naming every catalog procedure (after `filter`) without a non-blank `description` or `summary`. `docs()` keeps `tags` and `hidden` as literal types when you write them inline (other fields stay `DocsMeta`), so `@ts-pf/mcp`'s `all({ tags })` and hidden filters work in types too. Unconverted schemas become `{ kind: 'unavailable' }` — they do not fail the catalog. A procedure with `.expand()` gets `expand: { key, at, fields }` (each field an output `CatalogSchema`; left out with `schemas: false`). Its `output` is the wide schema.

Documentation pages (HTML, the same as markdown, `llms.txt`) from the catalog, as a map you look a request up in:

```ts
import { catalog } from '@ts-pf/docs'
import { docsPages } from '@ts-pf/docs/pages'

const pages = docsPages(catalog(contract, { prefix: '/rpc' }), {
  title: 'Planet API',
  url: 'https://api.example.com',
  openapi: '/openapi.json', // only if you serve one
})
export function serveDocs(request: Request) {
  const page = pages.get(new URL(request.url).pathname)
  return page ? new Response(page.body, { headers: page.headers }) : null
}
```

Addresses: `/docs`, `/docs/api/<first path segment>`, `/docs/mcp` (with `mcp: { url, name?, tools: describeTools(toolset) }`), each also with `.md`; `/docs/api/<area>/<call>.md` (one call); `/llms.txt`, `/docs/llms.txt`, `/docs/api/<area>/llms.txt` (the indexes: every call, or only the areas when that is over 20,000 characters), `/docs/style.css`, `/docs/copy.js` (the copy buttons, the only script). Move them with `path`. `mcp` and `openapi` are linked at the top of every page: don't repeat them in `links`. An index line is the title and the first sentence of `summary` or `description`, so make that sentence tell the call from its neighbours. Headings are `docs({ title })`, or else the path; an area's is its path segment, or `areas: { faqs: 'FAQs' }` (an unknown area throws). Every text is plain text with `` `code` `` spans, never markdown or HTML. Each call has a `curl` and a JSON answer made from its schemas (not for files, streams or what has no JSON Schema): give a field `examples` or a default to choose its value there, and mark what the caller fills in with `<…>` in `requestHeaders` (`'Bearer <token>'` → `$TOKEN`). In a test, `expect(await auditSamples(contract)).toEqual([])`: it finds requests that break a rule JSON Schema can't carry (`.refine()`); fix them with `examples`. With `@ts-pf/public-api`, don't call it: pass `docs: {}`.

## API

- `docs`, `getDocs`, `catalog`, `walkContract`
- `registerJsonSchemaConverter`, `toJsonSchema`
- `canonicalize` (sorted-keys copy for byte-stable JSON)
- `@ts-pf/docs/pages`: `docsPages`, `auditSamples`; types `SampleFinding`, `DocsPage`, `DocsPagesOptions`, `DocsTool`, `DocsSection`, `DocsItem`, `DocsLink`, `DocsFacts`, `DocsEffect`

## Pair with

- OpenAPI: [`@ts-pf/openapi`](../../openapi/agent/openapi.md)
- Split-repo `.d.ts`: [`@ts-pf/codegen`](../../codegen/agent/codegen.md) (`emit()` prints JSDoc from `docs()`)
- Descriptions live on existing `.meta()` — not `.docs()` on the builder

## Don't

- `.docs()` on the contract builder.
- Serve the catalog from `FetchHandler` (`GET /rpc/...` answers `405 METHOD_NOT_ALLOWED`; the RPC prefix serves procedures only).
- Write docs pages or an `llms.txt` by hand for a contract; `docsPages()` keeps them current.
- Call `docsPages()` per request. Render once at start.
- Walk an implemented `app` — pass `contract`.
- REST `method` / `path` / path params in `docs()` meta. (The separate `http` meta key belongs to the userland GET bridge; `catalog()` copies it into `meta` untouched.)
