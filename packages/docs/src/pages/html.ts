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

/** Only our own files, and nothing inline: these pages may share an origin with a sign-in. */
export const CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

export function renderHtml(page: Page, site: Site): string {
  const isIndex = page.path === site.path
  const title = isIndex ? page.title : `${page.title} · ${site.title}`
  const links = site.pages.map(({ path, title: label }) => {
    const current = path === page.path ? ' aria-current="page"' : ''
    const name = path === site.path ? 'Overview' : label
    const inner = path === page.path ? sectionLinks(page) : ''
    return `<li><a href="${escapeHtml(path)}"${current}>${renderInline(name)}</a>${inner}</li>`
  })
  const top = [
    ...site.top,
    { label: 'llms.txt', href: indexPath(site.path) },
  ].map(({ label, href }) => {
    const current = href === page.path ? ' aria-current="page"' : ''
    return `<a href="${escapeHtml(href)}"${current}>${escapeHtml(label)}</a>`
  })
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="${escapeHtml(site.path)}/style.css">
<link rel="alternate" type="text/markdown" href="${escapeHtml(page.path)}.md">
<link rel="describedby" type="text/plain" href="${escapeHtml(indexPath(site.path))}">
<script src="${escapeHtml(site.path)}/copy.js" type="module"></script>
</head>
<body>
<header><a href="${escapeHtml(site.path)}">${renderInline(site.title)}</a>
<nav aria-label="Reference"><a href="#/pages">All pages</a> ${top.join(' ')}</nav></header>
<div>
<main>
<h1>${renderInline(page.title)}</h1>
${page.blocks.map(renderBlock).join('\n')}
</main>
<nav id="/pages" aria-label="Pages">
<ul>
${links.join('\n')}
</ul>
<p><a href="${escapeHtml(page.path)}.md">This page as markdown</a></p>
</nav>
</div>
</body>
</html>
`
}

/** The parts of a page that can be linked to, such as its calls. */
function sectionLinks({ blocks }: Page): string {
  const links = blocks.flatMap((block) =>
    block.kind === 'heading' && block.id !== undefined
      ? [
          `<li><a href="#${encodeURIComponent(block.id)}">${renderInline(block.text)}</a></li>`,
        ]
      : [],
  )
  return links.length > 0 ? `<ul>${links.join('')}</ul>` : ''
}

function renderBlock(block: Block): string {
  switch (block.kind) {
    case 'heading': {
      const { level, id } = block
      const label = renderInline(block.text)
      return id === undefined
        ? `<h${level}>${label}</h${level}>`
        : `<h${level} id="${escapeHtml(id)}"><a href="#${encodeURIComponent(id)}">${label}</a></h${level}>`
    }
    case 'text':
      return `<p>${block.parts.map(renderInline).join('')}${block.copy ? ` ${copyButton(block.copy.label, block.copy.value)}` : ''}</p>`
    case 'code':
      return renderCode(block)
    case 'sides':
      return `<div class="sides">
<div>
${block.samples.map(renderBlock).join('\n')}
</div>
<div>
${block.fields.map(renderBlock).join('\n')}
</div>
</div>`
    case 'items':
      return renderItems(block.items)
  }
}

function renderItems(items: readonly Item[]): string {
  const rows = items.map(({ head, text, items: nested = [], code }) => {
    const note = text ? `<p>${renderInline(text)}</p>` : ''
    const inner = nested.length > 0 ? renderItems(nested) : ''
    const line = head.map(renderInline).join('')
    return code
      ? `<li><details><summary>${line}</summary>${note}${inner}${renderCode(code)}</details></li>`
      : `<li>${line}${note}${inner}</li>`
  })
  return `<ul>${rows.join('\n')}</ul>`
}

function renderCode({ label, code }: Code): string {
  return `<figure><figcaption>${escapeHtml(label)} ${copyButton('Copy')}</figcaption><pre tabindex="0"><code>${escapeHtml(code)}</code></pre></figure>`
}

/** Copies `value`, or else the code it is above. Hidden until the script runs. */
function copyButton(label: string, value?: string): string {
  const data = value === undefined ? '' : ` data-copy="${escapeHtml(value)}"`
  return `<button type="button" class="copy"${data} hidden>${escapeHtml(label)}</button>`
}

function renderInline(inline: Inline): string {
  if (typeof inline === 'string') {
    return codeSpans(inline)
      .map((part) =>
        typeof part === 'string' ? escapeHtml(part) : codeElement(part.code),
      )
      .join('')
  }
  if ('code' in inline) return codeElement(inline.code)
  const href =
    'page' in inline
      ? `${inline.page}${inline.id ? `#${encodeURIComponent(inline.id)}` : ''}`
      : inline.href
  return `<a href="${escapeHtml(href)}">${renderInline(inline.label)}</a>`
}

const codeElement = (code: string) => `<code>${escapeHtml(code)}</code>`

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char)
}
