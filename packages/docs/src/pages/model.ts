/**
 * What a page says, before it is HTML or markdown. Both are printed from this,
 * so they can't disagree. A `string` is plain text from a person: only
 * `` `code` `` in it is markup, and everything else is escaped.
 */
export type Inline =
  | string
  | { readonly code: string }
  | { readonly label: string; readonly href: string }
  /** Another page: the HTML one links to HTML, the markdown one to markdown. */
  | { readonly label: string; readonly page: string; readonly id?: string }

export type Item = {
  readonly head: readonly Inline[]
  readonly text?: string
  readonly items?: readonly Item[]
  /** What it looks like. The HTML opens it on a click. */
  readonly code?: Code
}

/** Something to paste. */
export type Code = {
  readonly code: string
  /** What it is, such as `Request`. */
  readonly label: string
  readonly language?: 'sh' | 'json'
}

export type Block =
  | {
      readonly kind: 'heading'
      readonly level: 2 | 3
      readonly text: string
      readonly id?: string
    }
  | {
      readonly kind: 'text'
      readonly parts: readonly Inline[]
      /** A button at its end that copies something else than the text. */
      readonly copy?: { readonly label: string; readonly value: string }
    }
  | ({ readonly kind: 'code' } & Code)
  /** Side by side where there is room, and else one after the other. */
  | {
      readonly kind: 'sides'
      readonly samples: readonly Block[]
      readonly fields: readonly Block[]
    }
  | { readonly kind: 'items'; readonly items: readonly Item[] }

export type Page = {
  /** Its address as HTML. The markdown is at the same address plus `.md`. */
  readonly path: string
  readonly title: string
  /** What is on it, for the index. */
  readonly note: string
  readonly blocks: readonly Block[]
}

/** What every page of one set shares. */
export type Site = {
  readonly title: string
  readonly path: string
  readonly pages: readonly Page[]
}

export const heading = (level: 2 | 3, text: string, id?: string): Block => ({
  kind: 'heading',
  level,
  text,
  ...(id === undefined ? {} : { id }),
})

export const text = (...parts: Inline[]): Block => ({ kind: 'text', parts })

export const code = (
  label: string,
  value: string,
  language?: Code['language'],
): Block => ({
  kind: 'code',
  label,
  code: value,
  ...(language && { language }),
})

export const list = (items: readonly Item[]): Block => ({
  kind: 'items',
  items,
})

/** Splits plain text at its `` `code` `` spans. */
export function codeSpans(value: string): (string | { code: string })[] {
  return value
    .split(/`([^`\n]+)`/)
    .map((part, index) => (index % 2 === 1 ? { code: part } : part))
    .filter((part) => part !== '')
}
