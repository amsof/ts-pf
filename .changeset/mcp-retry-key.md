---
'@ts-pf/mcp': minor
'@ts-pf/public-api': minor
---

`mcp({ retryKey: 'id' })`, also `expose({ retryKey })`, names the input field that makes a repeated call safe. A write or destructive tool is listed with `idempotentHint: true`, and `audit()` reports an error when the model is not asked for the field, such as an id made in `.inject()`: that gives each repeat a new id, so the work is done twice. The docs now also cover limiting refused tokens and caching the test of committed API documents.
