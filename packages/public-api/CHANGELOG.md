# @ts-pf/public-api

## 1.13.0

### Minor Changes

- [#131](https://github.com/amsof/ts-pf/pull/131) [`75ddab1`](https://github.com/amsof/ts-pf/commit/75ddab10b4b2428b3a56098367eb0e68ff131467) Thanks [@crobinson42](https://github.com/crobinson42)! - Docs pages are easier to find a way around, for AI apps and for people.
  
  - Each call has a markdown page of its own (`/docs/api/<area>/<call>.md`), and `llms.txt` links every one of them with a line on what it does. When that would be over 20,000 characters it links the areas, and each area has an `llms.txt` of its own. An AI app finds and reads a call in two or three files, and never has to read a whole area.
  - MCP and OpenAPI are linked at the top of every page and of `llms.txt`. `docsPages()` takes the address of the document as `openapi`; `createPublicApi({ docs })` sets it to `/openapi.json`, and takes `docs: { openapi }` for a version at its own `path`. If you have the document in `links`, move it to `openapi`.
  - The pages are in neutral greys, light and dark, with the links in the text underlined.

### Patch Changes

- Updated dependencies [[`75ddab1`](https://github.com/amsof/ts-pf/commit/75ddab10b4b2428b3a56098367eb0e68ff131467)]:
  - @ts-pf/docs@1.13.0
  - @ts-pf/http@1.13.0
  - @ts-pf/mcp@1.13.0
  - @ts-pf/openapi@1.13.0
  - @ts-pf/protocol@1.13.0
  - @ts-pf/server@1.13.0
  - @ts-pf/server-http@1.13.0

## 1.12.0

### Minor Changes

- [#129](https://github.com/amsof/ts-pf/pull/129) [`38b6dec`](https://github.com/amsof/ts-pf/commit/38b6dec85bee41a0a5ae9f2b4d00a7c4770124e3) Thanks [@crobinson42](https://github.com/crobinson42)! - Docs pages: what the first app that used them was missing.
  
  - `areas: { faqs: 'FAQs' }` in `docsPages()` and in `createPublicApi({ docs })` sets the heading of an area.
  - The pages of `createPublicApi` say how to get an access token, from `authorizationServers`. Remove a section of your own that says the same.
  - `auditSamples(contract)` in `@ts-pf/docs/pages` checks each sample request against its input schema, for rules that JSON Schema can't carry.
  - Links to a call in the markdown pages go to its heading. A union that is used again is named by its type, not `value`. A `YYYY-MM-DD` pattern is shown as that, and its sample is a date.
  - An error that several calls on a page give shows its sample once. A boolean in a sample is `false`, so that a pasted request switches nothing on.

### Patch Changes

- Updated dependencies [[`38b6dec`](https://github.com/amsof/ts-pf/commit/38b6dec85bee41a0a5ae9f2b4d00a7c4770124e3)]:
  - @ts-pf/docs@1.12.0
  - @ts-pf/http@1.12.0
  - @ts-pf/mcp@1.12.0
  - @ts-pf/openapi@1.12.0
  - @ts-pf/protocol@1.12.0
  - @ts-pf/server@1.12.0
  - @ts-pf/server-http@1.12.0

## 1.11.0

### Minor Changes

- [#127](https://github.com/amsof/ts-pf/pull/127) [`c892fe5`](https://github.com/amsof/ts-pf/commit/c892fe5fb6c22e60a2ec9d85b0282abfd623268c) Thanks [@crobinson42](https://github.com/crobinson42)! - Documentation pages from a contract, for people and for AI apps.
  
  - `docsPages(catalog, options)` in the new `@ts-pf/docs/pages` prints HTML pages, the same pages as markdown, and `llms.txt`, as a map from address to `{ body, headers }`. Each call has a `curl` command and a sample answer made from its schemas where JSON can carry them, and the MCP page has setup for Claude Code, all with copy buttons. One small script of its own for those, and nothing loaded from elsewhere.
  - `createPublicApi({ docs: {} })` serves them at `/docs` and `/llms.txt`, with each call's permission and MCP tool. Off by default, because it shows the tools' texts to everybody. `scopes` in `publicApiSpec()` can also be an object that says what each scope allows.
  - `title` in `docs()` and `expose()`, `.title()` on a tool and `$tool({ title })`: the heading in the pages, and the title MCP clients show. In OpenAPI it is the `summary` of an operation that has none.
  - `describeTools(toolset)` in `@ts-pf/mcp` lists a toolset's tools without a caller.

### Patch Changes

- Updated dependencies [[`c892fe5`](https://github.com/amsof/ts-pf/commit/c892fe5fb6c22e60a2ec9d85b0282abfd623268c)]:
  - @ts-pf/docs@1.11.0
  - @ts-pf/mcp@1.11.0
  - @ts-pf/openapi@1.11.0
  - @ts-pf/http@1.11.0
  - @ts-pf/protocol@1.11.0
  - @ts-pf/server@1.11.0
  - @ts-pf/server-http@1.11.0

## 1.10.0

### Minor Changes

- [#125](https://github.com/amsof/ts-pf/pull/125) [`667ae1a`](https://github.com/amsof/ts-pf/commit/667ae1ac683caf2128341f37147895244fca5e9a) Thanks [@crobinson42](https://github.com/crobinson42)! - `mcp({ retryKey: 'id' })`, also `expose({ retryKey })`, names the input field that makes a repeated call safe. A write or destructive tool is listed with `idempotentHint: true`, and `audit()` reports an error when the model is not asked for the field, such as an id made in `.inject()`: that gives each repeat a new id, so the work is done twice. The docs now also cover limiting refused tokens and caching the test of committed API documents.

### Patch Changes

- Updated dependencies [[`667ae1a`](https://github.com/amsof/ts-pf/commit/667ae1ac683caf2128341f37147895244fca5e9a)]:
  - @ts-pf/mcp@1.10.0
  - @ts-pf/docs@1.10.0
  - @ts-pf/http@1.10.0
  - @ts-pf/openapi@1.10.0
  - @ts-pf/protocol@1.10.0
  - @ts-pf/server@1.10.0
  - @ts-pf/server-http@1.10.0

## 1.9.0

### Minor Changes

- [#121](https://github.com/amsof/ts-pf/pull/121) [`7c1f077`](https://github.com/amsof/ts-pf/commit/7c1f0772af7acbf0e262641c4a4e3f939fd0ecca) Thanks [@crobinson42](https://github.com/crobinson42)! - New package `@ts-pf/public-api`: one contract as a public API. `createPublicApi(app, { spec, url, verifyToken })` serves `/v1/<path>` for developers and `/mcp` for AI apps behind the same bearer tokens, with `/openapi.json` and the metadata that tells an app where to get one. Every procedure says its scope, effect and description with `expose()`, and every call is checked against the scopes its token carries.
  
  `@ts-pf/mcp`: `bindTools(toolset, { visible })` adds one listing predicate to every tool, a host's inner tools included.

### Patch Changes

- Updated dependencies [[`c8fc453`](https://github.com/amsof/ts-pf/commit/c8fc453e777074ac0efb8b31146db778bea9fbaa), [`7c1f077`](https://github.com/amsof/ts-pf/commit/7c1f0772af7acbf0e262641c4a4e3f939fd0ecca)]:
  - @ts-pf/mcp@1.9.0
  - @ts-pf/docs@1.9.0
  - @ts-pf/http@1.9.0
  - @ts-pf/openapi@1.9.0
  - @ts-pf/protocol@1.9.0
  - @ts-pf/server@1.9.0
  - @ts-pf/server-http@1.9.0
