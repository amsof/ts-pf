import { headingLine, markdownLink, oneLine } from './markdown.js'
import type { Page, Site } from './model.js'

/** The index an AI app reads first (https://llmstxt.org): short, with links to the markdown pages. */
export function renderLlmsTxt(
  site: Site,
  options: {
    description: string
    url: string
    links: readonly { label: string; href: string }[]
  },
): string {
  const entry = ({ path, title, note }: Page) =>
    `- ${markdownLink(title, `${options.url}${path}.md`)}: ${oneLine(note)}`
  const links = options.links.map(({ label, href }) => {
    const target = href.startsWith('/') ? `${options.url}${href}` : href
    return `- ${markdownLink(label, target)}`
  })
  return `${[
    headingLine(1, site.title),
    ...(options.description ? [`> ${oneLine(options.description)}`] : []),
    '## Documentation',
    site.pages.map(entry).join('\n'),
    ...(links.length > 0 ? ['## More', links.join('\n')] : []),
  ].join('\n\n')}\n`
}
