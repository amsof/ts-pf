import type { CatalogSchema, JsonSchema } from '../types.js'
import type { Inline, Item } from './model.js'

/** Which fields need a word: a caller must know what to send, a reader what may be missing. */
export type Side = 'input' | 'output'

/** One remark about a value, such as `1 to 9 characters`. */
type Note = readonly Inline[]

type Shape = {
  /** TypeScript-like: `string`, `"a" | "b"`, `object[]`. */
  type: string
  notes: Note[]
  text?: string
  items: Item[]
}

/**
 * The fields of a value, nested, with their descriptions and limits. A value
 * that is not an object is one item. A definition used again is described
 * once and then named by where that was, which also ends a recursion.
 */
export function schemaItems(schema: CatalogSchema, side: Side): Item[] {
  if (schema.kind === 'unavailable') return [{ head: ['Not described.'] }]
  if (schema.kind === 'stream') {
    return [
      {
        head: ['A stream. Each item:'],
        items: schema.item ? schemaItems(schema.item, side) : [],
      },
    ]
  }
  return jsonSchemaItems(schema.jsonSchema, side)
}

export function jsonSchemaItems(schema: JsonSchema, side: Side): Item[] {
  const shape = new SchemaReader(schema, side).read(schema, '')
  if (shape.type === 'object' && shape.notes.length === 0 && !shape.text) {
    return shape.items
  }
  return [toItem([], shape)]
}

function toItem(name: Item['head'], shape: Shape, first: Note[] = []): Item {
  const notes = [...first, ...shape.notes]
  return {
    head: [
      ...name,
      { code: shape.type },
      ...notes.flatMap((note) => [', ', ...note]),
    ],
    ...(shape.text && { text: shape.text }),
    ...(shape.items.length > 0 && { items: shape.items }),
  }
}

class SchemaReader {
  /** Where each definition was described: `''` for the whole value. */
  private readonly described = new Map([['#', '']])

  constructor(
    private readonly root: JsonSchema,
    private readonly side: Side,
  ) {}

  read(schema: unknown, at: string): Shape {
    if (schema === false) return shapeOf('never')
    if (!isRecord(schema)) return shapeOf('any')
    const shape = this.readKind(schema, at)
    return {
      ...shape,
      notes: [...shape.notes, ...remarks(schema)],
      ...(typeof schema.description === 'string' && {
        text: schema.description,
      }),
    }
  }

  private readKind(schema: JsonSchema, at: string): Shape {
    if (typeof schema.$ref === 'string') return this.readRef(schema.$ref, at)
    if ('const' in schema) return shapeOf(JSON.stringify(schema.const))
    if (Array.isArray(schema.enum)) {
      return shapeOf(schema.enum.map((v) => JSON.stringify(v)).join(' | '))
    }
    if (schema.allOf || schema.anyOf || schema.oneOf) {
      return this.readCombined(schema, at)
    }
    if (Array.isArray(schema.type)) {
      return oneOf(
        schema.type.map((type) => this.readType({ ...schema, type }, at)),
      )
    }
    return this.readType(schema, at)
  }

  private readRef(ref: string, at: string): Shape {
    const target = resolveRef(this.root, ref)
    const before = this.described.get(ref)
    if (before !== undefined) {
      const type = isRecord(target) ? target.type : undefined
      return shapeOf(typeof type === 'string' ? type : 'value', [
        before
          ? ['the same shape as ', { code: before }]
          : ['the same shape as the whole value'],
      ])
    }
    this.described.set(ref, at)
    const shape = this.read(target, at)
    // Nothing nested: shorter to say again than to point at.
    if (shape.items.length === 0) this.described.delete(ref)
    return shape
  }

  /** `allOf`, `anyOf` and `oneOf`, with whatever stands beside them. */
  private readCombined(schema: JsonSchema, at: string): Shape {
    const { allOf, anyOf, oneOf: either, ...own } = schema
    const readAll = (members: unknown) =>
      Array.isArray(members)
        ? members.map((member) =>
            this.read(this.requiring(member, schema.required), at),
          )
        : []
    const union = readAll(anyOf ?? either)
    return merge([
      this.readKind(own, at),
      ...readAll(allOf),
      ...(union.length > 0 ? [oneOf(union)] : []),
    ])
  }

  /** A member with what is required beside it: its fields may be named there. */
  private requiring(member: unknown, names: unknown): unknown {
    if (!Array.isArray(names) || names.length === 0) return member
    if (!isRecord(member)) return member
    const fields =
      typeof member.$ref === 'string'
        ? resolveRef(this.root, member.$ref)
        : member
    if (!isRecord(fields) || !isRecord(fields.properties)) return member
    const own = Array.isArray(fields.required) ? fields.required : []
    return { ...fields, required: [...own, ...names] }
  }

  private readType(schema: JsonSchema, at: string): Shape {
    const isObject = isRecord(schema.properties)
    const type = schema.type ?? (isObject ? 'object' : 'any')
    if (type === 'object') return this.readObject(schema, at)
    if (type === 'array') return this.readArray(schema, at)
    return shapeOf(String(type), type === 'null' ? [] : limits(schema))
  }

  private readObject(schema: JsonSchema, at: string): Shape {
    const properties = isRecord(schema.properties) ? schema.properties : {}
    const patterns = isRecord(schema.patternProperties)
      ? schema.patternProperties
      : {}
    const required = Array.isArray(schema.required) ? schema.required : []
    const items = [
      ...Object.entries(properties).map(([name, value]) => {
        const shape = this.read(value, at ? `${at}.${name}` : name)
        const isRequired = required.includes(name)
        const need = isRequired ? 'required' : 'optional'
        const isNews = this.side === 'input' || !isRequired
        return toItem([{ code: name }, ' '], shape, isNews ? [[need]] : [])
      }),
      ...Object.entries(patterns).map(([pattern, value]) =>
        toItem(
          ['Keys that match ', { code: pattern }, ': '],
          this.read(value, at ? `${at}.*` : '*'),
        ),
      ),
    ]
    const notes = range(schema.minProperties, schema.maxProperties, 'key')
    const rest = schema.additionalProperties
    if (rest !== true && !isRecord(rest))
      return { type: 'object', notes, items }
    if (items.length > 0) {
      return {
        type: 'object',
        notes: [...notes, ['other keys may be there']],
        items,
      }
    }
    const names = this.read(schema.propertyNames ?? { type: 'string' }, at)
    const value = this.read(rest, at ? `${at}.*` : '*')
    return {
      ...value,
      type: `Record<${names.type}, ${value.type}>`,
      notes: [...notes, ...each('each value ', value.notes)],
    }
  }

  private readArray(schema: JsonSchema, at: string): Shape {
    if (Array.isArray(schema.prefixItems)) {
      return this.readTuple(schema.prefixItems, schema.items, at)
    }
    const item = this.read(schema.items, `${at}[]`)
    return {
      ...item,
      type: arrayOf(item.type),
      notes: [...limits(schema), ...each('each ', item.notes)],
    }
  }

  private readTuple(first: unknown[], rest: unknown, at: string): Shape {
    const parts = first.map((part, index) => ({
      name: `[${index}]`,
      shape: this.read(part, `${at}[${index}]`),
    }))
    const types = parts.map(({ shape }) => shape.type)
    if (isRecord(rest)) {
      const shape = this.read(rest, `${at}[]`)
      parts.push({ name: '[...]', shape })
      types.push(`...${arrayOf(shape.type)}`)
    }
    const isPlain = parts.every(
      ({ shape: { notes, text, items } }) =>
        notes.length === 0 && !text && items.length === 0,
    )
    return {
      type: `[${types.join(', ')}]`,
      notes: [],
      items: isPlain
        ? []
        : parts.map(({ name, shape }) => toItem([{ code: name }, ' '], shape)),
    }
  }
}

function shapeOf(type: string, notes: Note[] = []): Shape {
  return { type, notes, items: [] }
}

function arrayOf(type: string): string {
  return / [|&] /.test(type) ? `(${type})[]` : `${type}[]`
}

function each(prefix: string, notes: readonly Note[]): Note[] {
  return notes.map((note) => [prefix, ...note])
}

const unique = (values: string[]) => [...new Set(values)]

function allNotes(shapes: readonly Shape[]): Note[] {
  const notes = shapes.flatMap((shape) => shape.notes)
  return [
    ...new Map(notes.map((note) => [JSON.stringify(note), note])).values(),
  ]
}

function oneOf(shapes: Shape[]): Shape {
  const type = unique(shapes.map((shape) => shape.type)).join(' | ')
  const nested = shapes.filter(({ items }) => items.length > 0)
  const texts = unique(shapes.flatMap(({ text }) => text ?? []))
  // Next to `null`, what is said of the one other member is clear.
  const isChoice = shapes.filter((shape) => shape.type !== 'null').length > 1
  const notes = allNotes(shapes)
  if (isChoice && (nested.length > 1 || texts.length > 1 || notes.length > 0)) {
    return {
      type,
      notes: [['one of these']],
      items: shapes.map((shape, index) =>
        toItem([`Option ${index + 1}: `], shape),
      ),
    }
  }
  const [text] = texts
  return {
    type,
    notes,
    ...(text && { text }),
    items: nested.flatMap(({ items }) => items),
  }
}

function merge(shapes: Shape[]): Shape {
  // A part that only limits the others, such as `{ required: [...] }`, has no type.
  const types = unique(shapes.map(({ type }) => type)).filter(
    (type) => type !== 'any',
  )
  const text = shapes.find((shape) => shape.text)?.text
  return {
    type: types.join(' & ') || 'any',
    notes: allNotes(shapes),
    ...(text && { text }),
    items: shapes.flatMap(({ items }) => items),
  }
}

function range(low: unknown, high: unknown, unit = ''): Note[] {
  const count = (n: unknown) =>
    unit ? `${n} ${unit}${n === 1 ? '' : 's'}` : `${n}`
  const min = typeof low === 'number' && low > Number.MIN_SAFE_INTEGER
  const max = typeof high === 'number' && high < Number.MAX_SAFE_INTEGER
  if (min && max) {
    return [
      [low === high ? `exactly ${count(low)}` : `${low} to ${count(high)}`],
    ]
  }
  if (min) return [[`at least ${count(low)}`]]
  return max ? [[`at most ${count(high)}`]] : []
}

function limits(schema: JsonSchema): Note[] {
  const { format, pattern, exclusiveMinimum, exclusiveMaximum } = schema
  return [
    ...(typeof format === 'string' ? [[format]] : []),
    // A format's own pattern says nothing more, at length.
    ...(typeof pattern === 'string' && format === undefined
      ? [['matches ', { code: pattern }]]
      : []),
    ...range(schema.minLength, schema.maxLength, 'character'),
    ...range(schema.minimum, schema.maximum),
    ...(typeof exclusiveMinimum === 'number'
      ? [[`more than ${exclusiveMinimum}`]]
      : []),
    ...(typeof exclusiveMaximum === 'number'
      ? [[`less than ${exclusiveMaximum}`]]
      : []),
    ...(typeof schema.multipleOf === 'number'
      ? [[`a multiple of ${schema.multipleOf}`]]
      : []),
    ...range(schema.minItems, schema.maxItems, 'item'),
    ...(schema.uniqueItems === true ? [['no duplicates']] : []),
  ]
}

function remarks(schema: JsonSchema): Note[] {
  const [example] = Array.isArray(schema.examples) ? schema.examples : []
  return [
    ...('default' in schema
      ? [['default ', { code: JSON.stringify(schema.default) }]]
      : []),
    ...(example === undefined
      ? []
      : [['for example ', { code: JSON.stringify(example) }]]),
    ...(schema.deprecated === true ? [['deprecated']] : []),
  ]
}

/** `#/$defs/Book`, or a bare `Book` as TypeBox writes it. */
function resolveRef(root: JsonSchema, ref: string): unknown {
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

function isRecord(value: unknown): value is JsonSchema {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
