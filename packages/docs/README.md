# @ts-pf/docs

Opt-in procedure catalog for a ts-pf **contract**. Walks procedures into JSON you can render, snapshot, project to OpenAPI with [`@ts-pf/openapi`](../openapi), or print a portable `Contract` `.d.ts` with [`@ts-pf/codegen`](../codegen).

Agent docs: [`agent/docs.md`](agent/docs.md) (ships in the package: `node_modules/@ts-pf/docs/agent/docs.md`).

It also prints that catalog as [docs pages](#docs-pages): HTML, markdown and `llms.txt`.

This package does **not** serve HTTP, embed Scalar/Swagger, or invent REST paths. The protocol stays POST JSON RPC.

## Attach descriptions

Descriptions live on existing `.meta()`. The helper is sugar so the key stays stable:

```ts
import { procedure, router } from '@ts-pf/contract'
import { docs } from '@ts-pf/docs'
import { z } from 'zod'

export const contract = router({
  planet: {
    find: procedure
      .meta(docs({ description: 'Find a planet by id' }))
      .meta({ auth: true })
      .input(z.object({ id: z.number() }))
      .output(z.object({ id: z.number(), name: z.string() }))
      .errors({ NOT_FOUND: { status: 404 } }),
  },
})
```

`docs('Find a planet by id')` is shorthand for `docs({ description: 'Find a planet by id' })`. `docs.hidden: true` omits the procedure from `catalog()` unless you pass `filter: () => true`. `docs()` keeps `tags` and `hidden` as literal types when you write them inline (other fields, such as `title`, `summary` and `deprecated`, stay `DocsMeta`), so `@ts-pf/mcp`'s `all({ tags })` and hidden filters work in types too.

## Generate a catalog

```ts
import { catalog } from '@ts-pf/docs'
import { contract } from './contract.js'

const spec = catalog(contract, { prefix: '/rpc' })
// spec.procedures[0].key === 'planet/find'
// spec.procedures[0].href === '/rpc/planet/find'
// spec.protocol.method === 'POST'
console.log(JSON.stringify(spec, null, 2))
```

JSON Schema conversion uses Standard JSON Schema (`~standard.jsonSchema`) then TypeBox. Register more with `registerJsonSchemaConverter` (same accept-first pattern as `registerSchemaAdapter`). Unconverted schemas become `{ kind: 'unavailable', reason }` — they do not fail the catalog. `stream()` is `{ kind: 'stream', item? }` (the iterable is not converted; the item schema is). A procedure with `.expand()` (`@ts-pf/contract`) carries `expand: { key, at, fields }`, each field an output `CatalogSchema` (omitted with `schemas: false`). Codegen and OpenAPI read it. Protocol `VALIDATION` includes its `data.issues` schema on `protocolErrors`.

`catalog(contract, { requireDescription: true })` throws an `Error` listing every procedure in the catalog (after `filter`, so hidden ones are skipped by default) that has no non-blank `docs()` `description` or `summary` (the `docs()` fields `@ts-pf/mcp` and `@ts-pf/codegen` read; for MCP tool-level descriptions, including `.describe()` / `mcp()`, use `@ts-pf/mcp`'s `audit()`). Run it in a test or a build script to keep the API documented. Default `false`.

`walkContract(contract)` is public if you want a renderer of your own without going through `catalog()`.

## Docs pages

`docsPages()` from `@ts-pf/docs/pages` turns a catalog into documentation for people and for AI apps. It gives a map from address to file, so serving it is one lookup:

```ts
import { catalog } from '@ts-pf/docs'
import { docsPages } from '@ts-pf/docs/pages'
import { contract } from './contract.js'

const pages = docsPages(catalog(contract, { prefix: '/rpc' }), {
  title: 'Planet API',
  description: 'Find planets and name them.',
  url: 'https://api.example.com',
  openapi: '/openapi.json', // if you serve one
})

export function serveDocs(request: Request): Response | null {
  const page = pages.get(new URL(request.url).pathname)
  return page ? new Response(page.body, { headers: page.headers }) : null
}
```

| Address | What |
| --- | --- |
| `/docs` | How to make a call, your sections, the errors every call can give, and the list of pages |
| `/docs/api/<area>` | The calls that start with this path segment: a `curl` command, a sample answer and its own errors to copy, and input and output field by field |
| `/docs/mcp` | How to connect an AI app, with setup to copy for Claude Code, and the MCP tools, when you give them |
| each of these with `.md` | The same page as markdown |
| `/docs/api/<area>/<call>.md` | One call, with all the area page says about it. Only as markdown |
| `/llms.txt` and `/docs/llms.txt` | The index an AI app reads first ([llmstxt.org](https://llmstxt.org)) |
| `/docs/api/<area>/llms.txt` | The same for one area |
| `/docs/style.css`, `/docs/copy.js` | The stylesheet of the HTML pages, and the script of their copy buttons |

- Render once, at start. A new procedure is in every form with no docs edit, and a `hidden` one in none.
- An AI app finds and reads a call in two or three files, and never has to read a whole area. `llms.txt` links every call, with the first sentence of its `summary` or `description`; past 20,000 characters it links the areas instead, and each area's own `llms.txt` links its calls. Each call then has a page to itself.
- MCP (with `mcp`) and the OpenAPI document (with `openapi`) are linked at the top of every page and of `llms.txt`.
- Headings come from `docs({ title })`, or else the path. Texts come from `description`, or else `summary`, and from the descriptions in your schemas. They are plain text: only `` `code` `` is markup, and anything else is shown as written.
- Samples are made from your schemas. Put `examples` (`.meta({ examples: ['Dune'] })` in Zod) or a default on a field to choose its value; without one it is a plain filler such as `"string"`. A request has the required fields, and the optional ones with an example or a default. A filler can miss a rule that only your code knows, a `pattern` that is more than a prefix or a length, or `uniqueItems`: give such a field an example. There is no sample where JSON can't carry the value, or the schema has no JSON Schema: a file, a stream, `z.date()`. A boolean is `false`, so that a pasted request switches nothing on.
- Schemas can have rules that JSON Schema can't carry, such as a `.refine()` over two fields. `auditSamples(contract)`, from the same entry point, checks each request against its input schema and lists what does not fit, as `{ path, message }`. Expect `[]` in a test, and fix a finding with `examples`.
- An error that several calls on a page give shows its sample at the first one.
- The HTML runs one script, a few lines for the copy buttons, and loads nothing from elsewhere. Its headers keep every inline script and every other origin out, so it can share an address with a sign-in. Without the script the pages are complete, and have no buttons.
- Everything in the catalog's schemas and in these options becomes public. Filter the catalog first if some of it should not be.

Options: `title`, `description`, `path` (default `/docs`), `url` (the origin, for the samples and absolute links), `requestHeaders` (shown in the samples; `Bearer <access token>` becomes `Bearer $ACCESS_TOKEN` in a command), `areas` (headings where the path says too little: `{ faqs: 'FAQs' }`; an area with no call in the catalog throws), `sections` (`{ title, text?, items?: { name, text? }[] }`), `links` (`{ label, href }`), `openapi` (the address of the document: `https:` or on the same origin), `mcp` (`{ url, name?, text?, tools }`, with `name` what the setup samples call the server (default: from the title), and `tools` from [`describeTools()`](../mcp) in `@ts-pf/mcp`), and `factsOf(procedure)` (`{ effect?, permission?, retryKey? }`, read from your own meta).

For a public API, [`@ts-pf/public-api`](../public-api) does all of this with `docs: {}`. For a console to try calls in, point Scalar or Swagger UI at your [OpenAPI document](../openapi). For a look of your own, feed the markdown pages to your site.

## Project the catalog

The catalog is the portable spec (like `.proto` / `openapi.yaml`). Downstream packages print from it — they do not walk a live contract.

OpenAPI 3.1 (polyglot, POST JSON RPC only):

```ts
import { catalog } from '@ts-pf/docs'
import { openapi } from '@ts-pf/openapi'

const spec = openapi(catalog(contract, { prefix: '/rpc' }), {
  info: { title: 'Planet API', version: '1.0.0' },
})
```

Typed `.d.ts` for a split-repo `createClient<Contract>`:

```ts
import { catalog } from '@ts-pf/docs'
import { emit } from '@ts-pf/codegen'
import { writeFileSync } from 'node:fs'

writeFileSync('contract.d.ts', emit(catalog(contract, { prefix: '/rpc' })))
```

`emit()` prints JSDoc from `docs()`. Other `.meta()` keys stay on the catalog JSON.

Serve the JSON in **userland**, outside the RPC prefix (`GET /rpc/...` answers `405 METHOD_NOT_ALLOWED`; the RPC prefix serves procedures, not a spec):

```ts no-check
if (url.pathname === '/catalog.json') {
  return Response.json(catalog(contract, { prefix: '/rpc' }))
}
const result = await handler.handle(req, { prefix: '/rpc', context })
```

See [`@ts-pf/openapi`](../openapi) and [`@ts-pf/codegen`](../codegen).

## API

- `docs`, `getDocs`, `catalog`, `walkContract`
- `registerJsonSchemaConverter`, `toJsonSchema`
- `canonicalize` (sorted-keys copy for byte-stable JSON; `catalogHash()` in `@ts-pf/codegen` hashes it)
- `@ts-pf/docs/pages`: `docsPages(catalog, options)` → `ReadonlyMap<string, DocsPage>` (`{ body, headers }`); `auditSamples(contract, { filter? })` → `Promise<SampleFinding[]>` (`{ path, message }`; `filter` as in `catalog()`); types `SampleFinding`, `DocsPage`, `DocsPagesOptions`, `DocsTool`, `DocsSection`, `DocsItem`, `DocsLink`, `DocsFacts`, `DocsEffect`

## Not in this package

- OpenAPI / Swagger / Scalar (see [`@ts-pf/openapi`](../openapi))
- Typed-client `.d.ts` codegen (see [`@ts-pf/codegen`](../codegen))
- GET `/rpc/docs` or serving the catalog from `FetchHandler`
- REST `method` / `path` / path params
- Walking an implemented `app` (pass `contract`)
- `.docs()` on the contract builder
