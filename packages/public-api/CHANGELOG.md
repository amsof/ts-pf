# @ts-pf/public-api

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
