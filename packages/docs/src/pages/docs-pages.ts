import type { CatalogProcedure, ProcedureCatalog } from '../types.js'
import {
  type DocsFacts,
  type DocsLink,
  type DocsSection,
  type DocsTool,
  pagesOf,
} from './content.js'
import { CONTENT_SECURITY_POLICY, renderHtml } from './html.js'
import { renderLlmsTxt } from './llms-txt.js'
import { renderMarkdown } from './markdown.js'
import type { Site } from './model.js'
import { STYLE } from './style.js'

export type DocsPagesOptions = {
  /** What people call the API. The heading of the first page and of `llms.txt`. */
  title: string
  /** What it is for, in a sentence or two. */
  description?: string
  /** Where the pages are served. Default `/docs`. */
  path?: string
  /** The origin the API is served at, such as `https://api.example.com`. */
  url?: string
  /** Headers every call needs, to show in the example: `{ authorization: 'Bearer <token>' }`. */
  requestHeaders?: Readonly<Record<string, string>>
  /** More on the first page. */
  sections?: readonly DocsSection[]
  links?: readonly DocsLink[]
  /** Adds a page of MCP tools, and to each call its tool. */
  mcp?: { url: string; text?: string; tools: readonly DocsTool[] }
  /** What your meta says about a procedure. All of it is published. */
  factsOf?: (procedure: CatalogProcedure) => DocsFacts
}

/** One address, ready for `new Response(body, { headers })` or for a file. */
export type DocsPage = {
  readonly body: string
  readonly headers: Readonly<Record<string, string>>
}

/**
 * A catalog as documentation, by address: HTML pages, the same pages as
 * markdown (`.md`), and `llms.txt`. Render it once at start. It serves
 * nothing: look a request's `pathname` up in the map.
 */
export function docsPages(
  catalog: ProcedureCatalog,
  options: DocsPagesOptions,
): ReadonlyMap<string, DocsPage> {
  const { title, description = '', path = '/docs', url = '' } = options
  const links = options.links ?? []
  if (!/^(?:\/[\w.~-]+)+$/.test(path)) {
    throw new Error(`docsPages(): path "${path}" is not like "/docs"`)
  }
  for (const { href } of links) assertLink(href)

  const pages = pagesOf(catalog, {
    title,
    description,
    path,
    url,
    links,
    requestHeaders: options.requestHeaders ?? {},
    sections: options.sections ?? [],
    factsOf: options.factsOf ?? (() => ({})),
    ...(options.mcp && { mcp: options.mcp }),
  })
  const site: Site = { title, path, pages }
  const index = file(
    'text/plain',
    renderLlmsTxt(site, { description, url, links }),
  )
  return new Map([
    ...pages.flatMap((page): [string, DocsPage][] => [
      [
        page.path,
        file('text/html', renderHtml(page, site), {
          'content-security-policy': CONTENT_SECURITY_POLICY,
        }),
      ],
      [`${page.path}.md`, file('text/markdown', renderMarkdown(page))],
    ]),
    [`${path}/style.css`, file('text/css', STYLE)],
    // The root is where a tool looks first; beside the pages it is theirs alone.
    ['/llms.txt', index],
    [`${path}/llms.txt`, index],
  ])
}

function file(
  type: string,
  body: string,
  headers: Record<string, string> = {},
): DocsPage {
  return {
    body,
    headers: {
      'content-type': `${type}; charset=utf-8`,
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  }
}

function assertLink(href: string): void {
  if (!/^(?:https:\/\/|mailto:|\/(?!\/))[^\s<>\\]*$/.test(href)) {
    throw new Error(
      `docsPages(): link "${href}" is not https:, mailto: or an address on this origin`,
    )
  }
}
