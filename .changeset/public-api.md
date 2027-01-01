---
'@ts-pf/public-api': minor
'@ts-pf/mcp': minor
'@ts-pf/contract': patch
---

New package `@ts-pf/public-api`: one contract as a public API. `createPublicApi(app, { spec, url, verifyToken })` serves `/v1/<path>` for developers and `/mcp` for AI apps behind the same bearer tokens, with `/openapi.json` and the metadata that tells an app where to get one. Every procedure says its scope, effect and description with `expose()`, and every call is checked against the scopes its token carries.

`@ts-pf/mcp`: `bindTools(toolset, { visible })` adds one listing predicate to every tool, a host's inner tools included.
