---
'@ts-pf/docs': minor
'@ts-pf/public-api': minor
---

Docs pages are easier to find a way around, for AI apps and for people.

- Each call has a markdown page of its own (`/docs/api/<area>/<call>.md`), and `llms.txt` links every one of them with a line on what it does. When that would be over 20,000 characters it links the areas, and each area has an `llms.txt` of its own. An AI app finds and reads a call in two or three files, and never has to read a whole area.
- MCP and OpenAPI are linked at the top of every page and of `llms.txt`. `docsPages()` takes the address of the document as `openapi`; `createPublicApi({ docs })` sets it to `/openapi.json`, and takes `docs: { openapi }` for a version at its own `path`. If you have the document in `links`, move it to `openapi`.
- The pages are in neutral greys, light and dark, with the links in the text underlined.
