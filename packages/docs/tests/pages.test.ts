import { procedure, router } from '@ts-pf/contract'
import { stream } from '@ts-pf/stream'
import { Type } from 'typebox'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { catalog, docs } from '../src/index.js'
import {
  auditSamples,
  type DocsPagesOptions,
  type DocsTool,
  docsPages,
} from '../src/pages.js'

const Planet = z
  .object({ id: z.uuid(), name: z.string().describe('In English.') })
  .meta({ id: 'Planet' })

const LOST = { LOST: { status: 410 } }

const contract = router({
  planets: {
    find: procedure
      .input(z.object({ id: z.uuid().describe('From `planets.list`.') }))
      .output(z.object({ planet: Planet, near: z.array(Planet) }))
      .errors({ ...LOST, NO_PLANET: { status: 404, message: 'No such one.' } })
      .meta(docs({ title: 'Find a planet', description: 'One planet.' })),
    list: procedure.output(z.array(Planet)).errors(LOST).meta(docs('All.')),
  },
  starMaps: {
    draw: procedure.errors(LOST).meta(docs({ summary: 'Draws a map.' })),
    secret: procedure.meta(docs({ description: 'Ours.', hidden: true })),
  },
})

function pages(
  source: unknown = contract,
  options?: Partial<DocsPagesOptions>,
) {
  const all = docsPages(catalog(source, { prefix: '/rpc' }), {
    title: 'Planet API',
    ...options,
  })
  return {
    all,
    at: (path: string) => {
      const page = all.get(path)
      if (!page) throw new Error(`no page at ${path}`)
      return page.body
    },
  }
}

/** The markdown under `### Input` of a procedure that takes `schema`. */
function inputOf(schema: unknown) {
  const source = router({ a: { b: procedure.input(schema as never) } })
  const body = pages(source).at('/docs/api/a.md')
  return /### Input\n\n([\s\S]*?)\n\n###/.exec(body)?.[1]
}

describe('docsPages', () => {
  it('gives each area a page and an index, and each call a page as markdown', () => {
    expect([...pages().all.keys()]).toEqual([
      '/docs',
      '/docs.md',
      '/docs/api/planets',
      '/docs/api/planets/find.md',
      '/docs/api/planets/list.md',
      '/docs/api/planets.md',
      '/docs/api/planets/llms.txt',
      '/docs/api/starMaps',
      '/docs/api/starMaps/draw.md',
      '/docs/api/starMaps.md',
      '/docs/api/starMaps/llms.txt',
      '/docs/style.css',
      '/docs/copy.js',
      '/llms.txt',
      '/docs/llms.txt',
    ])
  })

  it('describes a call', () => {
    const body = pages().at('/docs/api/planets.md')
    expect(body).toContain(`## Find a planet

\`POST /rpc/planets/find\`

One planet.

Request:

\`\`\`sh
curl "$API_URL"/rpc/planets/find \\
  -H 'content-type: application/json' \\
  -d '{ "input": { "id": "3f0c8a52-6f0e-4b7a-9a55-0d6f3b1c2e41" } }'
\`\`\`

Answer:

\`\`\`json
{
  "ok": true,
  "output": {
    "planet": {
      "id": "3f0c8a52-6f0e-4b7a-9a55-0d6f3b1c2e41",
      "name": "string"
    },
    "near": [
      {
        "id": "b7e1d9c4-2a36-4f58-8c1d-5e9a7f403b62",
        "name": "string"
      }
    ]
  }
}
\`\`\`

### Errors

- \`NO_PLANET\` 404: No such one.

  \`\`\`json
  {
    "ok": false,
    "error": {
      "code": "NO_PLANET",
      "message": "No such one."
    }
  }
  \`\`\`

### Input

- \`id\` \`string\`, required, uuid: From \`planets.list\`.

### Output

- \`planet\` \`object\`
  - \`id\` \`string\`, uuid
  - \`name\` \`string\`: In English.
- \`near\` \`object[]\`, each the same shape as \`planet\`
`)
    expect(body).toContain('## planets.list')
    expect(pages().at('/docs/api/starMaps.md')).toContain('Draws a map.')
  })

  it('says once what every call declares', () => {
    expect(pages().at('/docs.md')).toContain('- `LOST` 410')
    expect(pages().at('/docs/api/planets.md')).not.toContain('LOST')
  })

  it('leaves a hidden procedure out of every file', () => {
    for (const { body } of pages().all.values()) {
      expect(body).not.toMatch(/secret|Ours/)
    }
  })

  it('writes llms.txt with absolute links when it knows the origin', () => {
    const { at } = pages(contract, {
      description: 'About\nplanets.',
      url: 'https://api.example.com',
      openapi: '/openapi.json',
      mcp: { url: 'https://api.example.com/mcp', tools: [] },
      links: [{ label: 'Help', href: 'mailto:help@example.com' }],
    })
    expect(at('/llms.txt')).toBe(`# Planet API

> About planets.

Start with the overview: how to make a call, and the errors every call can give. Each call below has a short page of its own, so open only those you need.

- [Overview](<https://api.example.com/docs.md>): How to call it, and the errors every call can give
- [MCP](<https://api.example.com/docs/mcp.md>): The same API as 0 tools for AI apps, at \`https://api.example.com/mcp\`
- [OpenAPI](<https://api.example.com/openapi.json>): Every call in one document, for API tools and code generators. To look up a call, its page is much shorter

## Planets

- [Find a planet](<https://api.example.com/docs/api/planets/find.md>): One planet
- [planets.list](<https://api.example.com/docs/api/planets/list.md>): All

## Star maps

- [starMaps.draw](<https://api.example.com/docs/api/starMaps/draw.md>): Draws a map

## More

- [Help](<mailto:help@example.com>)
`)
    expect(at('/docs/llms.txt')).toBe(at('/llms.txt'))
  })

  it('adds your sections, headers and facts', () => {
    const { at } = pages(contract, {
      requestHeaders: { authorization: 'Bearer <token>' },
      sections: [
        {
          title: 'Limits',
          text: 'Be kind.',
          items: [{ name: 'daily', text: '9' }],
        },
      ],
      factsOf: () => ({ effect: 'write', permission: 'p:w', retryKey: 'id' }),
    })
    expect(at('/docs.md')).toContain('authorization: Bearer <token>')
    expect(at('/docs.md')).toContain('## Limits\n\nBe kind.\n\n- `daily`: 9')
    expect(at('/docs/api/planets.md')).toContain(
      'Adds data. Permission: `p:w`. Safe to send again with the same `id`.',
    )
  })

  it('takes the heading of an area, and refuses one that is not there', () => {
    const { at } = pages(contract, { areas: { starMaps: 'Maps of the sky' } })
    expect(at('/docs/api/starMaps.md')).toContain('# Maps of the sky\n')
    expect(at('/llms.txt')).toContain('## Maps of the sky\n')
    expect(() => pages(contract, { areas: { starmaps: 'x' } })).toThrow(
      'no call starts with area "starmaps"',
    )
  })

  it('shows a sample of the same error once on a page', () => {
    const errors = { GONE: { message: 'No more.' } }
    const source = router({
      a: { b: procedure.errors(errors), c: procedure.errors(errors) },
      d: procedure,
    })
    const body = pages(source).at('/docs/api/a.md')
    expect(body.match(/- `GONE`: No more\./g)).toHaveLength(2)
    expect(body.match(/"code": "GONE"/g)).toHaveLength(1)
  })

  it('moves as a whole with `path`', () => {
    const { all, at } = pages(contract, { path: '/docs/v1' })
    expect(all.has('/docs')).toBe(false)
    expect(at('/docs/v1')).toContain('href="/docs/v1/api/planets"')
    expect(at('/docs/v1')).toContain('href="/docs/v1/llms.txt"')
  })

  it.each(['docs', '/docs/', '/', '/a b', '/"x'])(
    'refuses the path %j',
    (path) => {
      expect(() => pages(contract, { path })).toThrow(/is not like/)
    },
  )

  it.each([
    'javascript:alert(1)',
    '//evil.example',
    'data:text/html,x',
    '/\\evil.example',
    'x',
  ])('refuses the link %j', (href) => {
    expect(() => pages(contract, { links: [{ label: 'x', href }] })).toThrow(
      /is not https:/,
    )
  })
})

describe('the way around a large API', () => {
  const large = (areas: number, calls: number) => {
    const call = procedure.meta(
      docs({
        title: 'Do it',
        description: `Does ${'one '.repeat(40)}thing. And more.`,
      }),
    )
    const of = (count: number, name: string, value: unknown) =>
      Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`${name}${index}`, value]),
      )
    return pages(router(of(areas, 'area', of(calls, 'call', call)) as never))
  }

  it('names every call while the index stays short, and else the areas', () => {
    expect(large(2, 5).at('/llms.txt')).toContain(
      '(</docs/api/area1/call4.md>)',
    )

    const byArea = large(10, 30).at('/llms.txt')
    expect(byArea.length).toBeLessThan(20_000)
    expect(byArea).not.toContain('call4.md')
    expect(byArea).toContain('- [Area9](</docs/api/area9/llms.txt>): Do it, Do')

    const byCount = large(40, 100).at('/llms.txt')
    expect(byCount.length).toBeLessThan(20_000)
    expect(byCount).toContain(
      '- [Area9](</docs/api/area9/llms.txt>): 100 calls',
    )
  })

  it('gives an area an index of its calls, with a line on each', () => {
    const body = large(1, 2).at('/docs/api/area0/llms.txt')
    expect(body).toContain('- [All areas](</docs/llms.txt>)')
    const [, note] = /call1\.md>\): (.*)/.exec(body) ?? []
    expect(note).toMatch(/^Does one .* one …$/)
  })

  it('puts on the page of a call all that the area says about it', () => {
    const errors = { GONE: { message: 'No more.' } }
    const call = procedure.input(z.object({ id: z.string() })).errors(errors)
    const { at } = pages(router({ a: { b: call, c: call }, d: procedure }))
    const body = at('/docs/api/a/c.md')
    expect(body).toMatch(/^# a\.c\n\n> \[Index of these docs\]/)
    expect(body).toContain('Part of [A](</docs/api/a/llms.txt>).')
    expect(body).toContain('- `id` `string`, required')
    expect(body).toContain('"code": "GONE"')
    expect(body).not.toContain('a/b')
  })

  it('keeps one page for a call that is an area by itself', () => {
    const { all, at } = pages(
      router({ health: procedure, a: { b: procedure } }),
    )
    expect(at('/docs/api/health.md')).toContain('# Health\n')
    expect(at('/docs/api/health/llms.txt')).toContain('(</docs/api/health.md>)')
    expect(at('/docs/api/health/llms.txt')).not.toContain('All of this area')
    expect(all.has('/docs/api/health/health.md')).toBe(false)
  })

  it('takes the line on a call from its first sentence, or its summary', () => {
    const note = (meta: Parameters<typeof docs>[0]) => {
      const source = router({ a: { b: procedure.meta(docs(meta as never)) } })
      return /b\.md>\): (.*)/.exec(pages(source).at('/llms.txt'))?.[1]
    }
    expect(note({ description: 'Deep, e.g. this one. More.' })).toBe(
      'Deep, e.g. this one',
    )
    expect(note({ description: 'Long. More.', summary: 'Short.' })).toBe(
      'Short',
    )
    expect(note({ description: 'Long.', summary: ' ' })).toBe('Long')
  })

  it('leads straight to the call of an area that has one', () => {
    const body = large(300, 1).at('/llms.txt')
    expect(body).toContain('- [Do it](</docs/api/area9/call0.md>): Does one')
  })

  it('marks a deprecated call in the index', () => {
    const old = procedure.meta(docs({ description: 'Old.', deprecated: true }))
    expect(pages(router({ a: { b: old } })).at('/llms.txt')).toContain(
      '(</docs/api/a/b.md>): Deprecated. Old',
    )
  })

  it('has every file it links to', () => {
    const tool = {
      name: 'x',
      description: '',
      inputSchema: {},
      effect: 'read' as const,
      path: 'starMaps.draw',
    }
    const source = router({ ...contract, health: procedure })
    const mcp = { url: 'https://x.example/mcp', tools: [tool] }
    const { all } = pages(source, { mcp })
    for (const { body } of all.values()) {
      for (const [, href = ''] of body.matchAll(
        /(?:href="|\]\(<)(\/[^"#>]*)/g,
      )) {
        expect([...all.keys()]).toContain(href)
      }
    }
  })

  it('links MCP and OpenAPI at the top of every page', () => {
    const { all, at } = pages(contract, {
      openapi: '/openapi.json',
      mcp: { url: 'https://x.example/mcp', tools: [] },
    })
    for (const [path, { body }] of all) {
      if (path.endsWith('.md')) {
        expect(body.split('\n')[2]).toBe(
          '> [Index of these docs](</docs/llms.txt>) | [MCP](</docs/mcp.md>) | [OpenAPI](</openapi.json>)',
        )
      }
    }
    const [header] = /<header>[\s\S]*<\/header>/.exec(at('/docs/mcp')) ?? []
    expect(header).toContain('<a href="/docs/mcp" aria-current="page">MCP</a>')
    expect(header).toContain('<a href="/openapi.json">OpenAPI</a>')
    expect(pages().at('/docs')).not.toMatch(/>MCP<|>OpenAPI</)
    for (const openapi of ['javascript:x', 'mailto:a@example.com']) {
      expect(() => pages(contract, { openapi })).toThrow(/is not /)
    }
  })
})

describe('HTML pages', () => {
  it('links its markdown, its index and its stylesheet, and runs only its own script', () => {
    const page = pages().all.get('/docs/api/planets')
    expect(page?.body).toContain(
      '<link rel="alternate" type="text/markdown" href="/docs/api/planets.md">',
    )
    expect(page?.body).toContain('rel="describedby"')
    expect(page?.body).toContain(
      '<h2 id="planets/find"><a href="#planets%2Ffind">Find a planet</a></h2>',
    )
    expect(page?.body).toContain('href="#planets%2Ffind"')
    expect(page?.body.match(/<script[^>]*>/g)).toEqual([
      '<script src="/docs/copy.js" type="module">',
    ])
    expect(page?.body).not.toMatch(/style=|onclick=/)
    expect(page?.headers['content-security-policy']).toContain(
      "default-src 'none'; script-src 'self'; style-src 'self'",
    )
  })
})

it('keeps a label a label, and its code code', () => {
  const source = router({
    a: { b: procedure.meta(docs({ title: 'Get `x` e] f #' })) },
    pages: procedure,
  })
  const { at } = pages(source, { title: 'T] `y`' })
  expect(at('/llms.txt')).toContain('# T] `y`\n')
  expect(at('/docs/api/a.md')).toContain('[T\\] `y`](</docs.md>)')
  expect(at('/docs/api/a.md')).toContain('## Get `x` e] f \\#\n')
  expect(at('/docs/api/a')).toContain('>Get <code>x</code> e] f #</a></h2>')
  expect(at('/docs/api/pages').match(/id="pages"/g)).toHaveLength(1)
})

describe('text from a contract', () => {
  const nasty =
    '<script>alert(1)</script> [x](javascript:alert(1)) **b** _i_ a_b &lt; `<i>`\n# no heading\n1. no list\n- nor this'
  const source = router({
    '<b>"area"': {
      '<i>': procedure
        .input(z.object({ '<u>`': z.string().describe(nasty) }))
        .errors({ X: { message: nasty } })
        .meta(docs({ title: nasty, description: nasty })),
    },
  })
  const { all } = pages(source, { title: nasty, description: nasty })

  it('is never markup in HTML', () => {
    for (const { body, headers } of all.values()) {
      if (!headers['content-type']?.startsWith('text/html')) continue
      expect(body).not.toMatch(
        /<script(?! src="\/docs\/copy)|<b>|<i>|<u>|href="javascript/,
      )
    }
    expect(all.get('/docs')?.body).toContain('&lt;script&gt;')
    expect(all.get('/docs')?.body).toContain('<code>&lt;i&gt;</code>')
  })

  it('is never markup in markdown, and stays readable', () => {
    const body = all.get('/docs.md')?.body
    expect(body).toContain(
      '\\<script>alert(1)\\</script> [x\\](javascript:alert(1)) \\*\\*b\\*\\* \\_i\\_ a_b \\&lt; `<i>`\n\\# no heading\n1\\. no list\n\\- nor this',
    )
    const area = [...all].find(([path]) => /api.*\.md$/.test(path))?.[1].body
    expect(area).toContain('`` <u>` ``')
    expect(area).not.toMatch(/^# no heading/m)
  })
})

describe('fields', () => {
  it('names limits, defaults and choices', () => {
    expect(
      inputOf(
        z.object({
          a: z.string().min(1).max(1),
          b: z.int().min(1).default(5),
          c: z.enum(['x', 'y']).nullable(),
          d: z.array(z.string().max(9)).min(1).optional(),
          e: z.string().regex(/^\d+$/),
          f: z.record(z.string(), z.number()),
          g: z.number().gt(0).multipleOf(5),
          h: z.union([z.string(), z.array(z.number())]).array(),
          i: z.tuple([z.string(), z.number()]),
          j: z.unknown(),
        }),
      ),
    ).toBe(
      [
        '- `a` `string`, required, exactly 1 character',
        '- `b` `integer`, optional, at least 1, default `5`',
        '- `c` `"x" | "y" | null`, required',
        '- `d` `string[]`, optional, at least 1 item, each at most 9 characters',
        '- `e` `string`, required, matches `^\\d+$`',
        '- `f` `Record<string, number>`, required',
        '- `g` `number`, required, more than 0, a multiple of 5',
        '- `h` `(string | number[])[]`, required',
        '- `i` `[string, number]`, required',
        '- `j` `any`, required',
      ].join('\n'),
    )
  })

  it('shows the fields of a nullable object, and every option of a union', () => {
    const Point = z.object({ x: z.number() })
    expect(inputOf(z.object({ at: Point.nullable() }))).toBe(
      '- `at` `object | null`, required\n  - `x` `number`, required',
    )
    expect(
      inputOf(z.union([Point, z.object({ y: z.number().describe('Up.') })])),
    ).toBe(
      [
        '- `object`, one of these',
        '  - Option 1: `object`',
        '    - `x` `number`, required',
        '  - Option 2: `object`',
        '    - `y` `number`, required: Up.',
      ].join('\n'),
    )
  })

  it('joins an intersection', () => {
    expect(
      inputOf(
        z.intersection(
          z.object({ a: z.string() }),
          z.object({ b: z.string() }),
        ),
      ),
    ).toBe('- `a` `string`, required\n- `b` `string`, required')
  })

  it('ends a recursion where it began', () => {
    const Node = z.object({
      name: z.string(),
      get children() {
        return z.array(Node)
      },
    })
    expect(inputOf(Node)).toBe(
      '- `name` `string`, required\n- `children` `object[]`, required, each the same shape as the whole value',
    )
    expect(inputOf(z.object({ tree: Node }))).toContain(
      'each the same shape as `tree`',
    )
  })

  it('names a union that is used again by what it is', () => {
    const Time = z
      .union([z.object({ at: z.string() }), z.object({ day: z.string() })])
      .meta({ id: 'Time' })
    expect(inputOf(z.object({ arrive: Time, leave: Time }))).toContain(
      '- `leave` `object`, required, the same shape as `arrive`',
    )
  })

  it('takes any pattern', () => {
    expect(inputOf(z.object({ a: z.string().regex(/constructor/) }))).toBe(
      '- `a` `string`, required, matches `constructor`',
    )
  })

  it('shows a date pattern as a date', () => {
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    expect(inputOf(z.object({ day }))).toBe(
      '- `day` `string`, required, written as `YYYY-MM-DD`',
    )
    const source = router({ a: { b: procedure.input(z.object({ day })) } })
    expect(pages(source).at('/docs/api/a.md')).toContain('"day": "2026-01-31"')
  })

  it('reads TypeBox', () => {
    expect(
      inputOf(Type.Object({ a: Type.Union([Type.String(), Type.Null()]) })),
    ).toBe('- `a` `string | null`, required')
  })

  it('reads a schema with several types', () => {
    const source = catalog(router({ a: { b: procedure } }))
    for (const call of source.procedures) {
      call.input = {
        kind: 'json',
        jsonSchema: {
          type: ['object', 'null'],
          properties: { a: { type: ['string', 'null'], maxLength: 2 } },
        },
      }
    }
    const page = docsPages(source, { title: 'x' }).get('/docs/api/a.md')
    expect(page?.body).toContain(
      '- `object | null`\n  - `a` `string | null`, optional, at most 2 characters',
    )
  })

  it('keeps the text of a member of a union', () => {
    const at = z.string().describe('When.')
    expect(inputOf(z.object({ at: at.nullable() }))).toBe(
      '- `at` `string | null`, required: When.',
    )
    expect(
      inputOf(z.object({ at: z.union([at, z.number().describe('Age.')]) })),
    ).toBe(
      [
        '- `at` `string | number`, required, one of these',
        '  - Option 1: `string`: When.',
        '  - Option 2: `number`: Age.',
      ].join('\n'),
    )
  })

  it('does not say of every option what holds for one', () => {
    expect(
      inputOf(z.object({ id: z.union([z.uuid(), z.string().min(1)]) })),
    ).toBe(
      [
        '- `id` `string`, required, one of these',
        '  - Option 1: `string`, uuid',
        '  - Option 2: `string`, at least 1 character',
      ].join('\n'),
    )
  })

  it('says which part of a record or a tuple a limit is for', () => {
    expect(
      inputOf(
        z.object({
          a: z.record(z.enum(['x', 'y']), z.string().min(3)),
          b: z.tuple([z.string().describe('Name.')]).rest(z.number()),
        }),
      ),
    ).toBe(
      [
        '- `a` `Record<"x" | "y", string>`, required, each value at least 3 characters',
        '- `b` `[string, ...number[]]`, required',
        '  - `[0]` `string`: Name.',
        '  - `[...]` `number`',
      ].join('\n'),
    )
  })

  it.each([
    [
      'what is required beside allOf',
      {
        type: 'object',
        required: ['a'],
        allOf: [{ type: 'object', properties: { a: { type: 'string' } } }],
      },
      '- `a` `string`, required',
    ],
    [
      'a type beside anyOf',
      { type: 'string', minLength: 2, anyOf: [{ not: {} }, {}] },
      '- `string`, at least 2 characters',
    ],
    [
      'anyOf that only says what is required',
      {
        type: 'object',
        properties: { a: { type: 'string' } },
        anyOf: [{ required: ['a'] }, { required: ['b'] }],
      },
      '- `a` `string`, optional',
    ],
    [
      'an encoded reference',
      { $ref: '#/$defs/A%3CB%3E', $defs: { 'A<B>': { type: 'boolean' } } },
      '- `boolean`',
    ],
    [
      'a backtick in a pattern',
      { type: 'string', pattern: 'a`b' },
      '- `string`, matches `` a`b ``',
    ],
  ])('reads %s', (_, jsonSchema, expected) => {
    const source = catalog(router({ a: { b: procedure } }))
    for (const call of source.procedures) {
      call.input = { kind: 'json', jsonSchema }
    }
    const body = docsPages(source, { title: 'x' }).get('/docs/api/a.md')?.body
    expect(/### Input\n\n([\s\S]*?)\n\n###/.exec(body ?? '')?.[1]).toBe(
      expected,
    )
  })

  it('says when there is nothing to read', () => {
    expect(inputOf(z.object({}))).toBe('Nothing.')
    expect(inputOf(z.date())).toBe('- Not described.')
  })
})

describe('samples', () => {
  /** The JSON in the request of a procedure that takes `schema`. */
  function sampleFor(schema: unknown) {
    const source = catalog(router({ a: { b: procedure } }), { prefix: '/rpc' })
    for (const call of source.procedures) {
      call.input = {
        kind: 'json',
        jsonSchema:
          schema instanceof z.ZodType
            ? z.toJSONSchema(schema, { io: 'input' })
            : (schema as Record<string, unknown>),
      }
    }
    const body = docsPages(source, { title: 'x' }).get('/docs/api/a.md')?.body
    const sent = /-d '([\s\S]*?)'\n```/.exec(body ?? '')?.[1]
    return sent === undefined ? undefined : JSON.parse(sent).input
  }

  it('fits the schema it is made from', () => {
    const Author = z.object({ id: z.uuid(), email: z.email().nullable() })
    const schema = z.object({
      author: Author,
      other: z.intersection(Author, z.object({ age: z.int().positive() })),
      at: z.iso.datetime(),
      day: z.iso.date(),
      link: z.url(),
      short: z.string().max(3),
      long: z.string().min(20),
      digits: z.string().regex(/^\d+$/),
      share: z.number().gt(0).lt(1),
      step: z.int().min(7).multipleOf(5),
      below: z.int().max(-3),
      v7: z.uuidv7(),
      brief: z.email().max(10),
      time: z.iso.time(),
      prefixed: z.string().startsWith('bk_'),
      zip: z.string().regex(/^\d{5}$/),
      ulid: z.ulid(),
      price: z.number().min(19.99).multipleOf(0.01),
      tags: z.array(z.string()).min(12),
      none: z.array(z.string()).max(0),
      pair: z.tuple([z.string(), z.boolean()]),
      byName: z.record(z.string(), z.number()),
      byKey: z.record(z.enum(['x', 'y']), z.int()),
      state: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('in') }),
        z.object({ kind: z.literal('out'), due: z.iso.date() }),
      ]),
    })
    const sample = sampleFor(schema)
    expect(schema.safeParse(sample).error).toBeUndefined()
    expect(sample.state).toEqual({ kind: 'in' })
    expect(sample.author.email).toBe('person@example.com')
  })

  it('takes your example, then your default, and leaves other optional fields out', () => {
    expect(
      sampleFor(
        z.object({
          title: z.string().meta({ examples: ['Dune', 'Emma'] }),
          limit: z.int().default(20),
          sort: z.enum(['title', 'added']).default('added'),
          near: z
            .string()
            .optional()
            .meta({ examples: ['sea'] }),
          query: z.string().optional(),
          kind: z.enum(['a', 'b']).optional(),
        }),
      ),
    ).toEqual({ title: 'Dune', limit: 20, sort: 'added', near: 'sea' })
  })

  it('switches nothing on', () => {
    expect(sampleFor(z.object({ notify: z.boolean() }))).toEqual({
      notify: false,
    })
  })

  it('is checked against rules that JSON Schema has no words for', async () => {
    const Parcel = z
      .object({ kind: z.enum(['gift', 'plain']), note: z.string().optional() })
      .refine(({ kind, note }) => kind === 'plain' || note, {
        message: 'A gift needs a note.',
        path: ['note'],
      })
    const withNote = Parcel.meta({ examples: [{ kind: 'gift', note: 'a' }] })
    const source = (input: z.ZodType) =>
      router({
        parcels: { add: procedure.input(input), list: procedure },
        ours: procedure.input(Parcel).meta(docs({ hidden: true })),
      })
    expect(await auditSamples(source(Parcel))).toEqual([
      { path: 'parcels.add', message: 'note: A gift needs a note.' },
    ])
    expect(await auditSamples(source(withNote))).toEqual([])
  })

  it('takes an option of a union that has an end', () => {
    const Sum = z.object({
      op: z.string(),
      get left() {
        return z.union([Sum, z.object({ value: z.number() })])
      },
    })
    expect(sampleFor(z.object({ sum: Sum }))).toEqual({
      sum: { op: 'string', left: { value: 1 } },
    })
  })

  it('keeps the limits of every part', () => {
    const part = (a: object) => ({ type: 'object', properties: { a } })
    expect(
      sampleFor({
        required: ['a'],
        allOf: [
          part({ type: 'integer', minimum: 5 }),
          part({ type: 'integer', minimum: 3, maximum: 7 }),
        ],
      }),
    ).toEqual({ a: 5 })
  })

  it('is made quickly from a slow pattern and a huge limit', () => {
    const slow = z
      .string()
      .min(1e9)
      .regex(/^([a-zA-Z0-9]+)+@x$/)
    expect(sampleFor(z.object({ slow })).slow).toHaveLength(1000)
  })

  it('ends a recursion', () => {
    const Node = z.object({
      name: z.string(),
      get up() {
        return Node.nullable()
      },
      get children() {
        return z.array(Node)
      },
    })
    const sample = sampleFor(z.object({ tree: Node }))
    expect(sample).toEqual({
      tree: { name: 'string', up: null, children: [] },
    })
    expect(sampleFor(Node)).toEqual({ name: 'string', up: null, children: [] })
  })

  it('stays small when every definition names every other', () => {
    const names = Array.from({ length: 12 }, (_, index) => `D${index}`)
    const all = Object.fromEntries(
      names.map((name) => [
        name,
        { type: 'array', items: { $ref: `#/$defs/${name}` } },
      ]),
    )
    const schema = {
      $ref: '#/$defs/D0',
      $defs: Object.fromEntries(
        names.map((name) => [
          name,
          { type: 'object', properties: all, required: names },
        ]),
      ),
    }
    expect(JSON.stringify(sampleFor(schema)).length).toBeLessThan(10_000)
  })

  it('reads what is required in a member of a union', () => {
    expect(
      sampleFor({
        type: 'object',
        properties: { a: { type: 'string' }, b: { type: 'string' } },
        anyOf: [{ required: ['a'] }, { required: ['b'] }],
      }),
    ).toEqual({ a: 'string' })
  })

  it('has no request to paste for a file, and no answer for a stream', () => {
    expect(sampleFor(z.object({ photo: z.file() }))).toBeUndefined()
    const source = router({
      a: { b: procedure.output(stream(z.string())) },
    })
    const body = pages(source).at('/docs/api/a.md')
    expect(body).toContain('Request:')
    expect(body).not.toContain('Answer:')
  })

  it('is quoted for the terminal, with the placeholders as variables', () => {
    const source = router({
      a: {
        b: procedure.input(
          z.object({ t: z.string().default("it's `id` $(id) \n ```") }),
        ),
      },
    })
    const { at } = pages(source, {
      url: 'https://api.example.com',
      requestHeaders: {
        authorization: 'Bearer <access token>',
        x: '$a "b"',
        y: '<id>_x',
      },
    })
    const body = at('/docs/api/a.md')
    expect(body).toContain('````sh\ncurl https://api.example.com/rpc/a/b')
    expect(body).toContain('-H "authorization: Bearer $ACCESS_TOKEN"')
    expect(body).toContain(`-H 'x: $a "b"'`)
    expect(body).toContain(`-H "y: $\{ID}_x"`)
    expect(body).toContain(
      `-d '{ "input": { "t": "it'\\''s \`id\` $(id) \\n \`\`\`" } }'`,
    )
    expect(at('/docs.md')).toContain("export ACCESS_TOKEN='<access token>'")
    expect(at('/docs.md')).not.toContain('API_URL')
  })

  it('has buttons that stay hidden until the script runs', () => {
    const html = pages(contract, { url: 'https://api.example.com' }).at(
      '/docs/api/planets',
    )
    const buttons = html.match(/<button[^>]*>/g) ?? []
    expect(buttons.length).toBeGreaterThan(3)
    for (const button of buttons) expect(button).toContain(' hidden>')
    expect(html).toContain(
      'data-copy="https://api.example.com/rpc/planets/find"',
    )
  })
})

describe('MCP tools', () => {
  const same = catalog(contract).procedures[0]?.input
  const inputSchema = same?.kind === 'json' ? same.jsonSchema : {}
  const tools: DocsTool[] = [
    {
      name: 'planets_find',
      title: 'Find a planet',
      description: 'One planet.',
      inputSchema,
      effect: 'read',
      path: 'planets.find',
    },
    {
      name: 'find_mine',
      description: 'The one you own.',
      inputSchema: { type: 'object', properties: {} },
      effect: 'read',
      path: 'planets.find',
      through: 'call_planets_capability',
    },
    {
      name: 'sky_report',
      title: 'Sky report',
      description: 'All of it.',
      inputSchema: {
        type: 'object',
        properties: { day: { type: 'string' } },
        required: ['day'],
      },
      outputSchema: {
        type: 'object',
        properties: { stars: { type: 'integer' } },
      },
      effect: 'destructive',
      path: '',
    },
  ]
  const { at } = pages(contract, {
    mcp: { url: 'https://api.example.com/mcp', text: 'Sign in.', tools },
  })

  it('links a tool to its call: to its page, and in HTML to its heading', () => {
    const call = procedure.meta(docs({ title: 'Output  of it' }))
    const source = router({ a: { b: call, c: call } })
    const tool = (path: string) => ({
      name: path,
      description: '',
      inputSchema: {},
      effect: 'read' as const,
      path,
    })
    const mcp = { url: 'https://x.example', tools: [tool('a.b'), tool('a.c')] }
    const { at } = pages(source, { mcp })
    expect(at('/docs/mcp.md')).toContain('(</docs/api/a/b.md>)')
    expect(at('/docs/mcp.md')).toContain('(</docs/api/a/c.md>)')
    expect(at('/docs/mcp')).toContain('href="/docs/api/a#a%2Fc"')
  })

  it('names the server in a way the command takes', () => {
    const mcp = { url: 'https://x.example/mcp', name: 'a; rm -rf ~', tools }
    expect(pages(contract, { mcp }).at('/docs/mcp.md')).toContain(
      'http a-rm-rf https://x.example/mcp\n',
    )
  })

  it('shows a call what its tools change', () => {
    const body = at('/docs/api/planets.md')
    expect(body).toContain('`planets_find`. It takes the same input.')
    expect(body).toContain(
      '`find_mine`, called through `call_planets_capability`.\n\nThe one you own.\n\nThe tool takes nothing.',
    )
  })

  it('lists every tool, and describes one that is no call', () => {
    const body = at('/docs/mcp.md')
    expect(body).toContain(
      'claude mcp add --transport http planet-api https://api.example.com/mcp\n',
    )
    expect(body).toContain('"url": "https://api.example.com/mcp"')
    expect(body).toContain(
      '- `planets_find` [Find a planet](</docs/api/planets/find.md>): Only reads',
    )
    expect(body).toContain(`## Sky report

\`sky_report\`. Changes or deletes data.

All of it.

The tool takes:

- \`day\` \`string\`, required

Arguments:

\`\`\`json
{
  "day": "string"
}
\`\`\`

The tool gives back:

- \`stars\` \`integer\`, optional`)
    expect(at('/docs/mcp')).toContain('href="/docs/mcp#sky_report"')
    expect(at('/llms.txt')).toContain('/docs/mcp.md')
  })
})
