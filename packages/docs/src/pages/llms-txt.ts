import { headingLine, markdownLink, oneLine } from './markdown.js'
import { indexPath, type Page, type Site } from './model.js'

/**
 * Agents pay for the index each time they read it, and their tools cut long
 * files off without a word. This is about 5,000 tokens.
 */
const MAX_LENGTH = 20_000

/**
 * The index an AI app reads first (https://llmstxt.org). It names every call
 * with the address of its own page, so that any call is two requests away. When
 * that is too long it names the areas, each with an index of its own, so that
 * it is three.
 */
export function renderLlmsTxt(
  site: Site,
  options: {
    description: string
    url: string
    links: readonly { label: string; href: string }[]
  },
): string {
  const { url } = options
  const areas = site.pages.filter(({ calls }) => calls)
  const overview = site.pages.filter(({ path }) => path === site.path)
  const render = (how: string, body: readonly string[]) =>
    `${[
      headingLine(1, site.title),
      ...(options.description ? [`> ${oneLine(options.description)}`] : []),
      `Start with the overview: how to make a call, and the errors every call can give. ${how}`,
      [
        ...overview.map(({ path, note }) =>
          entry(url, 'Overview', `${path}.md`, note),
        ),
        ...site.top.map(({ label, href, markdown = href, note }) =>
          entry(url, label, markdown, note),
        ),
      ].join('\n'),
      ...body,
      ...(options.links.length > 0
        ? [
            '## More',
            options.links
              .map(({ label, href }) => entry(url, label, href))
              .join('\n'),
          ]
        : []),
    ].join('\n\n')}\n`

  const byArea = (noteOf: (area: Page) => string) =>
    render('Then open the index of an area below: it links a page per call.', [
      '## Areas',
      areas
        .map((area) => {
          const [only] = area.calls?.length === 1 ? area.calls : []
          return only
            ? entry(url, only.title, `${only.path}.md`, only.note)
            : entry(url, area.title, indexPath(area.path), noteOf(area))
        })
        .join('\n'),
    ])

  const full = render(
    'Each call below has a short page of its own, so open only those you need.',
    areas.flatMap((area) => [headingLine(2, area.title), callList(area, url)]),
  )
  if (full.length <= MAX_LENGTH) return full
  const titled = byArea(({ note }) => note)
  if (titled.length <= MAX_LENGTH) return titled
  return byArea(({ calls = [] }) => `${calls.length} calls`)
}

/** The index of one area. */
export function renderAreaIndex(area: Page, site: Site, url: string): string {
  const isOneCall = area.calls?.every(({ path }) => path === area.path)
  return `${[
    headingLine(1, `${area.title}: ${site.title}`),
    [
      entry(
        url,
        'Overview',
        `${site.path}.md`,
        'How to make a call, and the errors every call can give',
      ),
      entry(url, 'All areas', indexPath(site.path)),
      ...(isOneCall
        ? []
        : [
            entry(
              url,
              'All of this area on one page',
              `${area.path}.md`,
              'Long. Open it to use most of these calls',
            ),
          ]),
    ].join('\n'),
    '## Calls',
    callList(area, url),
  ].join('\n\n')}\n`
}

function callList({ calls = [] }: Page, url: string): string {
  return calls
    .map(({ path, title, note }) => entry(url, title, `${path}.md`, note))
    .join('\n')
}

function entry(url: string, label: string, href: string, note = ''): string {
  const link = markdownLink(
    label,
    href.startsWith('/') ? `${url}${href}` : href,
  )
  return note ? `- ${link}: ${oneLine(note)}` : `- ${link}`
}
