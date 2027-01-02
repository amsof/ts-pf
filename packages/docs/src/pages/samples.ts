import type { CatalogSchema, JsonSchema } from '../types.js'
import { isRecord, resolveRef } from './json-schema.js'

/** After this many values no more references are followed: definitions that all name each other have no other end. */
const MAX_VALUES = 300

/** A sample is for reading: a longer text or list is cut, and then does not fit. */
const MAX_LENGTH = 1000
const MAX_ITEMS = 100

const UUIDS = [
  '3f0c8a52-6f0e-4b7a-9a55-0d6f3b1c2e41',
  'b7e1d9c4-2a36-4f58-8c1d-5e9a7f403b62',
  '58a2c6f0-91d3-4e0b-b4f7-2c7d10e6a985',
]
const OTHER_UUIDS = [
  '0193e0a1-7c5b-7d3e-8f21-4b6a9c0d2e57', // version 7
  '1ef7c2a4-5b3d-6e10-9c42-3a8f5d7e1b06', // version 6
]

/** Values by JSON Schema `format`. Plain, so that nobody takes them for real data. */
const FORMATS: Readonly<Record<string, readonly string[]>> = {
  'date-time': ['2026-01-31T09:30:00Z', '2026-01-31T09:30:00'],
  date: ['2026-01-31'],
  time: ['09:30:00', '09:30:00Z', '09:30'],
  duration: ['PT1H'],
  email: ['person@example.com', 'a@b.co'],
  uri: ['https://example.com'],
  url: ['https://example.com'],
  hostname: ['example.com'],
  ipv4: ['192.0.2.1'],
  ipv6: ['2001:db8::1'],
  cidrv4: ['192.0.2.0/24'],
  cidrv6: ['2001:db8::/32'],
  e164: ['+15555550100'],
  base64: ['c3RyaW5n'],
  base64url: ['c3RyaW5n'],
  ulid: ['01JJXM5R8ZQ3V7K2N4P6S9T0WB'],
  nanoid: ['V1StGXR8_Z5jdHi6B-myT'],
  cuid: ['cjld2cjxh0000qzrmn831i7rn'],
  cuid2: ['tz4a98xxat96iws9zmbrgj3a'],
}

/** What short patterns tend to ask for. */
const PLAIN = ['string', 'STRING', '123', 'abc', 'ABC', 'a1']

/**
 * A value that fits the schema, to paste: an `examples` entry or the `default`
 * where there is one, and else one made from the type. Of optional fields only
 * those with an example or a default are in it. `undefined` when JSON can't
 * carry the value (a stream, a file) or the schema is not known.
 */
export function sampleOf(schema: CatalogSchema): unknown {
  return schema.kind === 'json' ? jsonSampleOf(schema.jsonSchema) : undefined
}

export function jsonSampleOf(schema: JsonSchema): unknown {
  return new Sampler(schema).sample()
}

class Sampler {
  private values = 0
  private uuids = 0
  private hasFile = false
  /** The definitions being read: one inside itself is left out. */
  private readonly open = new Set(['#'])

  constructor(private readonly root: JsonSchema) {}

  sample(): unknown {
    const value = this.read(this.root)
    return this.hasFile ? undefined : value
  }

  /** `undefined` when there is no end to it, or nothing fits. */
  private read(schema: unknown): unknown {
    this.values += 1
    if (schema === false) return undefined
    if (!isRecord(schema)) return {}
    const [known] = knownValues(schema)
    if (known !== undefined) return known
    if (typeof schema.$ref === 'string') return this.readRef(schema.$ref)
    if (Array.isArray(schema.allOf)) {
      if (this.values > MAX_VALUES) return undefined
      const { allOf, ...own } = schema
      return this.read(
        allOf.reduce<JsonSchema>(
          (all, member) => join(all, this.target(member)),
          own,
        ),
      )
    }
    const options = schema.anyOf ?? schema.oneOf
    if (Array.isArray(options)) return this.readUnion(schema, options)
    return this.readType(schema)
  }

  private readRef(ref: string): unknown {
    if (this.open.has(ref) || this.values > MAX_VALUES) return undefined
    this.open.add(ref)
    const value = this.read(resolveRef(this.root, ref))
    this.open.delete(ref)
    return value
  }

  /** The first option that has an end, and `null` only when no other has. */
  private readUnion(schema: JsonSchema, options: unknown[]): unknown {
    const { anyOf, oneOf, ...own } = schema
    const isNull = (option: unknown) =>
      isRecord(option) && option.type === 'null'
    const isAlone = !('type' in own || 'properties' in own || 'required' in own)
    for (const option of [
      ...options.filter((option) => !isNull(option)),
      ...options.filter(isNull),
    ]) {
      const value = this.read(isAlone ? option : join(own, this.target(option)))
      if (value !== undefined) return value
    }
    return undefined
  }

  /** What a member says, with its reference followed. */
  private target(member: unknown): JsonSchema {
    if (!isRecord(member)) return {}
    if (typeof member.$ref !== 'string') return member
    const { $ref, ...own } = member
    const target = resolveRef(this.root, $ref as string)
    return isRecord(target) ? { ...target, ...own } : own
  }

  private readType(schema: JsonSchema): unknown {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    const type = types.find((name) => name !== 'null') ?? types[0]
    switch (type) {
      case 'string':
        return this.readString(schema)
      case 'number':
      case 'integer':
        return numberIn(schema, type === 'integer')
      case 'boolean':
        return false // pasted as it is, it should switch nothing on
      case 'null':
        return null
      case 'array':
        return this.readArray(schema)
      default:
        return this.readObject(schema)
    }
  }

  private readString(schema: JsonSchema): string {
    const { format, pattern } = schema
    if (format === 'binary' || schema.contentEncoding === 'binary') {
      this.hasFile = true
    }
    const min = Math.min(numberOr(schema.minLength, 0), MAX_LENGTH)
    const max = numberOr(schema.maxLength, Infinity)
    const known = this.valuesOf(format)
    const plain = [...PLAIN, ...guesses(pattern)].map((text) =>
      text
        .repeat(Math.ceil(min / text.length) || 1)
        .slice(0, Math.max(min, Math.min(max, text.length))),
    )
    const value =
      known.find(
        (text) =>
          text.length >= min && text.length <= max && matches(text, pattern),
      ) ?? plain.find((text) => matches(text, pattern))
    return value ?? known[0] ?? plain[0] ?? ''
  }

  private valuesOf(format: unknown): readonly string[] {
    if (format === 'uuid' || format === 'guid') {
      const first = this.uuids % UUIDS.length
      this.uuids += 1
      return [...UUIDS.slice(first), ...OTHER_UUIDS]
    }
    return typeof format === 'string' && Object.hasOwn(FORMATS, format)
      ? (FORMATS[format] ?? [])
      : []
  }

  private readArray(schema: JsonSchema): unknown[] {
    const { prefixItems, items, minItems, maxItems } = schema
    if (Array.isArray(prefixItems)) {
      return prefixItems.map((item) => this.read(item) ?? null)
    }
    if (items === undefined || maxItems === 0) return []
    const count = typeof minItems === 'number' ? Math.max(1, minItems) : 1
    const values: unknown[] = []
    while (values.length < Math.min(count, MAX_ITEMS)) {
      const value = this.read(items)
      if (value === undefined) break
      values.push(value)
    }
    return values
  }

  private readObject(schema: JsonSchema): unknown {
    const properties = isRecord(schema.properties) ? schema.properties : {}
    const rest = schema.additionalProperties
    const required = Array.isArray(schema.required)
      ? schema.required.map(String)
      : []
    const fields = Object.entries(properties).filter(
      ([name, value]) => required.includes(name) || this.isGiven(value),
    )
    const others = required
      .filter((name) => !Object.hasOwn(properties, name) && isRecord(rest))
      .map((name): [string, unknown] => [name, rest])
    if (
      isRecord(rest) &&
      Object.keys(properties).length + others.length === 0
    ) {
      const key = this.read(schema.propertyNames ?? { const: 'key' })
      others.push([String(key), rest])
    }
    const values = [...fields, ...others].map(
      ([name, value]) => [name, this.read(value)] as const,
    )
    // Without a field it needs, it is not a value: a union then tries its next option.
    const lacks = values.some(
      ([name, value]) => value === undefined && required.includes(name),
    )
    return lacks
      ? undefined
      : Object.fromEntries(values.filter(([, value]) => value !== undefined))
  }

  /** An optional field is shown when its author gave a value for it. */
  private isGiven(schema: unknown): boolean {
    const field = this.target(schema)
    return [
      field,
      ...array(field.anyOf).map((option) => this.target(option)),
    ].some((option) => givenValues(option).length > 0)
  }
}

/** What the author gave as a value to use. */
function givenValues({ examples, ...schema }: JsonSchema): unknown[] {
  return [
    ...(Array.isArray(examples) ? examples.slice(0, 1) : []),
    ...('default' in schema ? [schema.default] : []),
  ]
}

/** Every value the schema names itself, best first. */
function knownValues(schema: JsonSchema): unknown[] {
  return [
    ...givenValues(schema),
    ...('const' in schema ? [schema.const] : []),
    ...(Array.isArray(schema.enum) ? schema.enum.slice(0, 1) : []),
  ]
}

/** Two schemas that both hold, as one. */
function join(a: JsonSchema, b: JsonSchema): JsonSchema {
  const fields = record(a.properties)
  const properties = {
    ...fields,
    ...Object.fromEntries(
      Object.entries(record(b.properties)).map(([name, value]) => [
        name,
        Object.hasOwn(fields, name) ? { allOf: [fields[name], value] } : value,
      ]),
    ),
  }
  const joined: JsonSchema = {
    ...a,
    ...b,
    ...stricter(a, b),
    required: [...array(a.required), ...array(b.required)],
    ...(Object.keys(properties).length > 0 && { properties }),
    ...(Boolean(a.allOf || b.allOf) && {
      allOf: [...array(a.allOf), ...array(b.allOf)],
    }),
  }
  // An example of one part is not one of the whole.
  if (a.properties && b.properties) {
    delete joined.examples
    delete joined.default
  }
  return joined
}

const LOW = ['minimum', 'exclusiveMinimum', 'minLength', 'minItems']
const HIGH = ['maximum', 'exclusiveMaximum', 'maxLength', 'maxItems']

/** The limits that both give, each as its stricter one. */
function stricter(a: JsonSchema, b: JsonSchema): JsonSchema {
  return Object.fromEntries(
    [...LOW, ...HIGH].flatMap((key) => {
      const [one, two] = [a[key], b[key]]
      if (typeof one !== 'number' || typeof two !== 'number') return []
      const pick = LOW.includes(key) ? Math.max : Math.min
      return [[key, pick(one, two)]]
    }),
  )
}

const record = (value: unknown): JsonSchema => (isRecord(value) ? value : {})
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const numberOr = (value: unknown, otherwise: number) =>
  typeof value === 'number' ? value : otherwise

/** `^bk_` → `bk_string`, `^[A-Z]{3}$` → `AAA`: enough for most codes and ids. */
function guesses(pattern: unknown): string[] {
  if (typeof pattern !== 'string') return []
  const [, start = ''] = /^\^([\w-]+)(?![\w-]*[?*+{|])/.exec(pattern) ?? []
  const count = Math.min(Number(/\{(\d+)/.exec(pattern)?.[1] ?? 1), 20)
  const runs = ['1', 'a', 'A'].map((char) => char.repeat(count || 1))
  return start
    ? [`${start}string`, ...runs.map((run) => start + run), start]
    : [...runs, '2026-01-31', '09:30', '2026-01-31T09:30:00Z']
}

/** A pattern can take time that doubles with each character, so long texts are not tried. */
const MAX_TRIED = 40

function matches(text: string, pattern: unknown): boolean {
  if (typeof pattern !== 'string') return true
  if (text.length > MAX_TRIED) return false
  try {
    return new RegExp(pattern, 'u').test(text)
  } catch {
    return true // not a pattern JavaScript knows
  }
}

function numberIn(schema: JsonSchema, isInteger: boolean): number {
  const limit = (key: string, otherwise: number) =>
    numberOr(schema[key], otherwise)
  const step = limit('multipleOf', 1)
  const min = limit('minimum', -Infinity)
  const max = limit('maximum', Infinity)
  const above = limit('exclusiveMinimum', -Infinity)
  const below = limit('exclusiveMaximum', Infinity)
  const low = Math.max(min, above)
  const high = Math.min(max, below)
  const first = Math.ceil(low / step) * step
  const last = Math.floor(high / step) * step
  const fits = (n: number) =>
    n >= min &&
    n <= max &&
    n > above &&
    n < below &&
    (!isInteger || Number.isInteger(n))
  return (
    [step, first, first + step, last, last - step, (low + high) / 2]
      // 19.99, and not 19.990000000000002.
      .map((n) => Number(n.toPrecision(12)))
      .find(fits) ?? step
  )
}
