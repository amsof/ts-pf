import type { McpEffect } from '@ts-pf/mcp/meta'

export const ACCESS_KEY = 'access' as const

/** What a procedure of a public API says about itself. All of it is published. */
export type ExposeOptions = {
  /** The permission a token needs to call it. */
  scope: string
  /** What it does to data. */
  effect: McpEffect
  /** A short name for people, such as `List books`: the heading in the docs, and the tool's title. */
  title?: string
  /** For developers in the OpenAPI document, and for AI models as the tool's text. */
  description: string
  summary?: string
  tags?: readonly string[]
  deprecated?: boolean
  /** Left out of the documents and the tools. A call still works, with its scope. */
  hidden?: boolean
  /** The input field that makes a repeated call safe: the same value again adds nothing. */
  retryKey?: string
  /** Extra search words for a tool host. */
  aliases?: readonly string[]
}

/** The options `mcp()` takes; the rest, but `scope`, are `docs()`'s. */
type McpOptions = Pick<ExposeOptions, 'effect' | 'retryKey' | 'aliases'>

type Exposed<M extends ExposeOptions> = {
  docs: Omit<M, 'scope' | keyof McpOptions>
  mcp: Pick<M, Extract<keyof M, keyof McpOptions>>
  access: Pick<M, 'scope'>
}

/**
 * The meta a procedure needs in a public API, for `.meta()`: `docs()`, `mcp()`
 * and its scope in one. Safe in contract files: it imports nothing.
 */
export function expose<const M extends ExposeOptions>(options: M): Exposed<M> {
  const { scope, effect, retryKey, aliases, ...docs } = options as ExposeOptions
  return {
    docs,
    mcp: {
      effect,
      ...(retryKey === undefined ? {} : { retryKey }),
      ...(aliases === undefined ? {} : { aliases }),
    },
    [ACCESS_KEY]: { scope },
  } as unknown as Exposed<M>
}

/** The scope a procedure's contract meta declares, or `undefined`. */
export function scopeOf(
  meta: Readonly<Record<string, unknown>>,
): string | undefined {
  const access = meta[ACCESS_KEY] as { scope?: unknown } | undefined
  return typeof access?.scope === 'string' ? access.scope : undefined
}
