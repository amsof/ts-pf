import {
  type Block,
  type Code,
  codeSpans,
  type Inline,
  type Item,
  type Page,
} from './model.js'

export function renderMarkdown(page: Page): string {
  const blocks = page.blocks.map(renderBlock)
  return `${[headingLine(1, page.title), ...blocks].join('\n\n')}\n`
}

function renderBlock(block: Block): string {
  switch (block.kind) {
    case 'heading':
      return headingLine(block.level, block.text)
    case 'text':
      return block.parts.map(renderInline).join('').trim()
    case 'code':
      return `${block.label}:\n\n${fenced(block)}`
    case 'sides':
      return [...block.samples, ...block.fields].map(renderBlock).join('\n\n')
    case 'items':
      return renderItems(block.items, '').trimEnd()
  }
}

function renderItems(items: readonly Item[], indent: string): string {
  return items
    .map(({ head, text, items: nested = [], code }) => {
      const line = head.map(renderInline).join('')
      const first = `${indent}- ${line}${text ? `: ${oneLine(text)}` : ''}`
      const inner = `${indent}  `
      return [
        first,
        ...(nested.length > 0 ? [renderItems(nested, inner)] : []),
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

function renderInline(inline: Inline): string {
  if (typeof inline === 'string') return markdownText(inline)
  if ('code' in inline) return codeSpan(inline.code)
  const href = 'page' in inline ? `${inline.page}.md` : inline.href
  return markdownLink(inline.label, href)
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
