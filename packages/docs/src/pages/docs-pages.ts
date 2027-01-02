import type { CatalogProcedure, ProcedureCatalog } from '../types.js'
import {
  type Content,
  type DocsFacts,
  type DocsLink,
  type DocsSection,
  type DocsTool,
  pagesOf,
  topLinks,
} from './content.js'
import { COPY_SCRIPT } from './copy-script.js'
import { CONTENT_SECURITY_POLICY, renderHtml } from './html.js'
import { renderAreaIndex, renderLlmsTxt } from './llms-txt.js'
import { anchorsOf, renderMarkdown } from './markdown.js'
import { indexPath, type Page, type Site } from './model.js'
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
   * Where the OpenAPI document is: `https:` or an address on the same origin,
   * such as `/openapi.json`. Linked at the top of every page.
   */
  openapi?: string
  /**
   * Adds a page of MCP tools, and to each call its tool, and links the page at the top of every other. `name` is what the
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
 * markdown (`.md`), each call as a markdown page of its own, and the `llms.txt`
 * that leads to those, with samples to copy. Render it once at start. It serves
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
  if (options.openapi !== undefined) {
    assertLink(options.openapi)
    if (options.openapi.startsWith('mailto:')) {
      throw new Error(
        `docsPages(): openapi "${options.openapi}" is not the address of a document`,
      )
    }
  }

  const known = new Set(catalog.procedures.map(({ path: [area] }) => area))
  for (const area of Object.keys(options.areas ?? {})) {
    if (!known.has(area)) {
      throw new Error(`docsPages(): no call starts with area "${area}"`)
    }
  }

  const content: Content = {
    title,
    description,
    path,
    url,
    links,
    requestHeaders: options.requestHeaders ?? {},
    areas: options.areas ?? {},
    sections: options.sections ?? [],
    factsOf: options.factsOf ?? (() => ({})),
    ...(options.openapi && { openapi: options.openapi }),
    ...(options.mcp && { mcp: options.mcp }),
  }
  const pages = pagesOf(catalog, content)
  const site: Site = { title, path, pages, top: topLinks(content) }
  const anchors = anchorsOf(pages)
  const markdown = (page: Page) =>
    file('text/markdown', renderMarkdown(page, site, anchors))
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
      ...(page.calls ?? []).map((call): [string, DocsPage] => [
        `${call.path}.md`,
        markdown(call),
      ]),
      // After its calls: a call that is an area by itself has the same address.
      [`${page.path}.md`, markdown(page)],
      ...(page.calls
        ? [
            [
              indexPath(page.path),
              file('text/plain', renderAreaIndex(page, site, url)),
            ] as [string, DocsPage],
          ]
        : []),
    ]),
    [`${path}/style.css`, file('text/css', STYLE)],
    [`${path}/copy.js`, file('text/javascript', COPY_SCRIPT)],
    // The root is where a tool looks first; beside the pages it is theirs alone.
    ['/llms.txt', index],
    [indexPath(path), index],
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
