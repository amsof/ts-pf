import type { CatalogProcedure, ProcedureCatalog } from '../types.js'
import {
  type DocsFacts,
  type DocsLink,
  type DocsSection,
  type DocsTool,
  pagesOf,
} from './content.js'
import { COPY_SCRIPT } from './copy-script.js'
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
  /**
   * Headers every call needs, to show in the samples. What is between `<` and
   * `>` is for the reader to fill in: `{ authorization: 'Bearer <token>' }`
   * becomes `Bearer $TOKEN` in a command.
   */
  requestHeaders?: Readonly<Record<string, string>>
  /** Headings of the areas where the path says too little: `{ faqs: 'FAQs' }`. */
  areas?: Readonly<Record<string, string>>
  /** More on the first page. */
  sections?: readonly DocsSection[]
  links?: readonly DocsLink[]
  /**
   * Adds a page of MCP tools, and to each call its tool. `name` is what the
   * setup samples call the server; default: made from the title.
   */
  mcp?: {
    url: string
    name?: string
    text?: string
    tools: readonly DocsTool[]
  }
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
 * markdown (`.md`), and `llms.txt`, with samples to copy. Render it once at start. It serves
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

  const known = new Set(catalog.procedures.map(({ path: [area] }) => area))
  for (const area of Object.keys(options.areas ?? {})) {
    if (!known.has(area)) {
      throw new Error(`docsPages(): no call starts with area "${area}"`)
    }
  }

  const pages = pagesOf(catalog, {
    title,
    description,
    path,
    url,
    links,
    requestHeaders: options.requestHeaders ?? {},
    areas: options.areas ?? {},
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
      [`${page.path}.md`, file('text/markdown', renderMarkdown(page, pages))],
    ]),
    [`${path}/style.css`, file('text/css', STYLE)],
    [`${path}/copy.js`, file('text/javascript', COPY_SCRIPT)],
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
