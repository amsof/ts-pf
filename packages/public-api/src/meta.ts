import type { McpEffect } from '@ts-pf/mcp/meta'

export const ACCESS_KEY = 'access' as const

/** What a procedure of a public API says about itself. All of it is published. */
export type ExposeOptions = {
  /** The permission a token needs to call it. */
  scope: string
  /** What it does to data. */
  effect: McpEffect
  /** For developers in the OpenAPI document, and for AI models as the tool's text. */
  description: string
  summary?: string
  tags?: readonly string[]
  deprecated?: boolean
  /** Left out of the documents and the tools. A call still works, with its scope. */
  hidden?: boolean
  /** Extra search words for a tool host. */
  aliases?: readonly string[]
}

type Exposed<M extends ExposeOptions> = {
  docs: Omit<M, 'scope' | 'effect' | 'aliases'>
  mcp: Pick<M, Extract<keyof M, 'effect' | 'aliases'>>
  access: Pick<M, 'scope'>
}

/**
 * The meta a procedure needs in a public API, for `.meta()`: `docs()`, `mcp()`
 * and its scope in one. Safe in contract files: it imports nothing.
 */
export function expose<const M extends ExposeOptions>(options: M): Exposed<M> {
  const { scope, effect, aliases, ...docs } = options as ExposeOptions
  return {
    docs,
    mcp: aliases === undefined ? { effect } : { effect, aliases },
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
