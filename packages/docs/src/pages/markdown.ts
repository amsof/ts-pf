import {
  type Block,
  type Code,
  codeSpans,
  type Inline,
  type Item,
  indexPath,
  type Page,
  type Site,
} from './model.js'

/** `anchors` are those of all pages: a link to a heading needs the headings of its page. */
export function renderMarkdown(
  page: Page,
  site: Site,
  anchors: Anchors,
): string {
  const blocks = page.blocks.map((block) => renderBlock(block, anchors))
  return `${[headingLine(1, page.title), topLine(site), ...blocks].join('\n\n')}\n`
}

/** The way to everything else, for a reader who came in by a link or a search. */
function topLine({ path, top }: Site): string {
  const links = [
    markdownLink('Index of these docs', indexPath(path)),
    ...top.map(({ label, href, markdown = href }) =>
      markdownLink(label, markdown),
    ),
  ]
  return `> ${links.join(' | ')}`
}

function renderBlock(block: Block, anchors: Anchors): string {
  switch (block.kind) {
    case 'heading':
      return headingLine(block.level, block.text)
    case 'text':
      return block.parts
        .map((part) => renderInline(part, anchors))
        .join('')
        .trim()
    case 'code':
      return `${block.label}:\n\n${fenced(block)}`
    case 'sides':
      return [...block.samples, ...block.fields]
        .map((part) => renderBlock(part, anchors))
        .join('\n\n')
    case 'items':
      return renderItems(block.items, anchors).trimEnd()
  }
}

function renderItems(
  items: readonly Item[],
  anchors: Anchors,
  indent = '',
): string {
  return items
    .map(({ head, text, items: nested = [], code }) => {
      const line = head.map((part) => renderInline(part, anchors)).join('')
      const first = `${indent}- ${line}${text ? `: ${oneLine(text)}` : ''}`
      const inner = `${indent}  `
      return [
        first,
        ...(nested.length > 0 ? [renderItems(nested, anchors, inner)] : []),
        ...(code ? [`\n${fenced(code).replace(/^/gm, inner)}\n`] : []),
      ].join('\n')
    })
    .join('\n')
}

function fenced({ code, language }: Code): string {
  const runs = code.match(/`{3,}/g) ?? []
  const fence = '`'.repeat(Math.max(2, ...runs.map((run) => run.length)) + 1)
  return `${fence}${language ?? ''}\n${code}\n${fence}`
}

function renderInline(inline: Inline, anchors: Anchors): string {
  if (typeof inline === 'string') return markdownText(inline)
  if ('code' in inline) return codeSpan(inline.code)
  if ('href' in inline) return markdownLink(inline.label, inline.href)
  if (inline.markdown) return markdownLink(inline.label, inline.markdown)
  const address = `${inline.page}.md`
  const heading = inline.id && anchors.get(`${address}#${inline.id}`)
  return markdownLink(inline.label, heading || address)
}

/** By `<path>.md#<id>`, where a heading is in markdown, which makes anchors from texts. */
export type Anchors = ReadonlyMap<string, string>

export function anchorsOf(pages: readonly Page[]): Anchors {
  return new Map(
    pages.flatMap(({ path, title, blocks }) => {
      const taken = new Set([slug(title)])
      return headingsIn(blocks).flatMap(({ text, id }) => {
        const anchor = unused(slug(text), taken)
        taken.add(anchor)
        return id === undefined
          ? []
          : [[`${path}.md#${id}`, `${path}.md#${anchor}`] as const]
      })
    }),
  )
}

function headingsIn(blocks: readonly Block[]): Heading[] {
  return blocks.flatMap((block) => {
    if (block.kind === 'heading') return [block]
    if (block.kind !== 'sides') return []
    return headingsIn([...block.samples, ...block.fields])
  })
}

type Heading = Extract<Block, { kind: 'heading' }>

/** As GitHub and most viewers make it: `Find a planet` → `find-a-planet`. */
function slug(heading: string): string {
  return heading
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
    .replaceAll(' ', '-')
}

/** A heading that is there already gets a number. */
function unused(anchor: string, taken: ReadonlySet<string>): string {
  let free = anchor
  for (let count = 1; taken.has(free); count += 1) free = `${anchor}-${count}`
  return free
}

export function headingLine(level: number, text: string): string {
  // `#`s at the end of a heading would be dropped.
  return `${'#'.repeat(level)} ${oneLine(text).replace(/#+$/, '\\$&')}`
}

export function markdownLink(label: string, href: string): string {
  const text = codeSpans(label.replace(/\s+/g, ' ').trim())
    .map((part) =>
      typeof part === 'string'
        ? escapeText(part).replace(/(?<!\\)[[\]]/g, '\\$&')
        : codeSpan(part.code),
    )
    .join('')
  return `[${text}](<${href}>)`
}

/** Plain text that markdown shows as it is, apart from its `code` spans. */
export function markdownText(value: string): string {
  return (
    codeSpans(value.replaceAll('\r', ''))
      .map((part) =>
        typeof part === 'string' ? escapeText(part) : codeSpan(part.code),
      )
      .join('')
      .split('\n')
      // A first line with a space before it goes on after something else.
      .map((line, index) =>
        escapeLineStart(index > 0 ? line.trimStart() : line),
      )
      .join('\n')
  )
}

export function oneLine(value: string): string {
  return markdownText(value.replace(/\s+/g, ' ').trim())
}

/** Only what would be read as markup, so that the text stays readable as text. */
function escapeText(value: string): string {
  return value.replace(
    /[\\`*<]|(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])|\](?=[([:])|&(?=#?\w+;)|~(?=~)/g,
    '\\$&',
  )
}

/** A line of text that starts like a heading, a list, a quote, a table or a rule. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(?:[#>|=:+-]|\d+(?=[.)]))/, (start) =>
      /^\d/.test(start) ? start : `\\${start}`,
    )
    .replace(/^(\d+)([.)])/, '$1\\$2')
}

function codeSpan(code: string): string {
  const runs = code.match(/`+/g) ?? []
  const fence = '`'.repeat(Math.max(0, ...runs.map((run) => run.length)) + 1)
  const pad = runs.length > 0 ? ' ' : ''
  return `${fence}${pad}${code.replace(/\s+/g, ' ')}${pad}${fence}`
}
