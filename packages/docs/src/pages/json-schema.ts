import type { JsonSchema } from '../types.js'

/** `#/$defs/Book`, or a bare `Book` as TypeBox writes it. */
export function resolveRef(root: JsonSchema, ref: string): unknown {
  if (ref === '#') return root
  const keys = ref.startsWith('#/')
    ? ref.slice(2).split('/').map(unescapePointer)
    : ['$defs', ref]
  return keys.reduce<unknown>(
    (node, key) =>
      (isRecord(node) || Array.isArray(node)) && Object.hasOwn(node, key)
        ? (node as JsonSchema)[key]
        : undefined,
    root,
  )
}

function unescapePointer(key: string): string {
  const plain = key.replaceAll('~1', '/').replaceAll('~0', '~')
  try {
    return decodeURIComponent(plain)
  } catch {
    return plain // a name with a `%` of its own
  }
}

export function isRecord(value: unknown): value is JsonSchema {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
