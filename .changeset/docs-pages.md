---

'@ts-pf/docs': minor
'@ts-pf/mcp': minor
'@ts-pf/public-api': minor
'@ts-pf/openapi': minor
'@ts-pf/contract': patch
---

Documentation pages from a contract, for people and for AI apps.

- `docsPages(catalog, options)` in the new `@ts-pf/docs/pages` prints HTML pages, the same pages as markdown, and `llms.txt`, as a map from address to `{ body, headers }`. Each call has a `curl` command and a sample answer made from its schemas where JSON can carry them, and the MCP page has setup for Claude Code, all with copy buttons. One small script of its own for those, and nothing loaded from elsewhere.
- `createPublicApi({ docs: {} })` serves them at `/docs` and `/llms.txt`, with each call's permission and MCP tool. Off by default, because it shows the tools' texts to everybody. `scopes` in `publicApiSpec()` can also be an object that says what each scope allows.
- `title` in `docs()` and `expose()`, `.title()` on a tool and `$tool({ title })`: the heading in the pages, and the title MCP clients show. In OpenAPI it is the `summary` of an operation that has none.
- `describeTools(toolset)` in `@ts-pf/mcp` lists a toolset's tools without a caller.
