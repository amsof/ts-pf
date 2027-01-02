---
'@ts-pf/docs': minor
'@ts-pf/public-api': minor
---

Docs pages: what the first app that used them was missing.

- `areas: { faqs: 'FAQs' }` in `docsPages()` and in `createPublicApi({ docs })` sets the heading of an area.
- The pages of `createPublicApi` say how to get an access token, from `authorizationServers`. Remove a section of your own that says the same.
- `auditSamples(contract)` in `@ts-pf/docs/pages` checks each sample request against its input schema, for rules that JSON Schema can't carry.
- Links to a call in the markdown pages go to its heading. A union that is used again is named by its type, not `value`. A `YYYY-MM-DD` pattern is shown as that, and its sample is a date.
- An error that several calls on a page give shows its sample once. A boolean in a sample is `false`, so that a pasted request switches nothing on.
