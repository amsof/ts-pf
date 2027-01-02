import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { publicApiSpec } from '../src/index.js'
import { api, contract, toolkit, url } from './fixture.js'

const spec = publicApiSpec(contract, {
  title: 'Shelf',
  name: 'shelf',
  version: '2.3',
  description: 'Read and change a shelf.',
  scopes: {
    'books:read': 'See your books',
    'books:write': 'Change your books',
  },
})

const toolset = toolkit.$toolset({
  tools: {
    list_books: toolkit.books.list,
    rename_book: toolkit.books.rename
      .describe('Ask for the title first.')
      .inject({ id: () => '1' }),
    count_books: toolkit.$tool({
      title: 'Count books',
      description: 'How many there are.',
      effect: 'read',
      input: z.object({}),
      run: () => 1,
    }),
  },
})

const shelf = api({ spec, docs: {}, mcp: { toolset } })
const get = (path: string, from = shelf) => from.fetch(new Request(url + path))
const body = async (path: string) => (await get(path))?.text()

describe('docs', () => {
  it('are off until asked for', async () => {
    for (const path of ['/docs', '/docs.md', '/llms.txt']) {
      expect(await get(path, api())).toBeNull()
    }
  })

  it('are served without a token, as HTML and as text', async () => {
    const page = await get('/docs')
    expect(page?.status).toBe(200)
    expect(page?.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(page?.headers.get('content-security-policy')).toContain("'none'")
    expect(await page?.text()).toContain('<h1>Shelf API 2.3</h1>')
    expect(await body('/llms.txt')).toContain(
      `(<${url}/docs/api/books/rename.md>)`,
    )
    expect(await body('/docs')).toContain('<a href="/openapi.json">OpenAPI</a>')
    expect(await body('/docs.md')).toContain('- `books:read`: See your books')
    expect(await body('/docs.md')).toContain('- `MISSING_SCOPE` 403')
  })

  it('describe each call with its permission and its tool', async () => {
    const books = await body('/docs/api/books.md')
    expect(books).toContain('`POST /v2/books/rename`')
    expect(books).toContain('Adds data. Permission: `books:write`.')
    expect(books).toContain(
      '`rename_book`.\n\nAsk for the title first.\n\nThe tool takes:\n\n- `title` `string`, required',
    )
    expect(await body('/docs/mcp.md')).toContain('## Count books')
  })

  it('say how to get a token', async () => {
    expect(await body('/docs.md')).toContain(
      `- \`${url}\`: The authorization server, which gives out the tokens. What it supports, and how to register an app, is usually at \`${url}/.well-known/oauth-authorization-server\`.`,
    )
    const other = api({
      docs: { areas: { books: 'Your books' } },
      authorizationServers: ['https://login.example.com/eu/'],
    })
    const page = await (await get('/docs.md', other))?.text()
    expect(page).toContain(
      '`https://login.example.com/.well-known/oauth-authorization-server/eu`',
    )
    expect(page).toContain('[Your books](')
  })

  it('name no hidden procedure', async () => {
    for (const path of ['/docs', '/docs/mcp', '/llms.txt', '/docs/api/books']) {
      expect(await body(path)).not.toMatch(/secret|For ourselves/)
    }
    expect(await get('/docs/api/secret')).toBeNull()
  })

  it('leave every other address as it was', async () => {
    const plain = api()
    expect(await (await get('/openapi.json'))?.json()).toEqual(
      await (await get('/openapi.json', plain))?.json(),
    )
    for (const path of ['/oauth/authorize', '/docs/nothing', '/']) {
      expect(await get(path)).toBeNull()
    }
    expect(
      await shelf.fetch(new Request(`${url}/docs`, { method: 'POST' })),
    ).toBeNull()
  })

  it('of two versions live side by side', async () => {
    const old = api({ docs: { path: '/docs/v1' } })
    const both = async (path: string) =>
      (await get(path)) ?? (await get(path, old))
    expect(await (await both('/docs'))?.text()).toContain('/docs/llms.txt')
    const oldPage = await (await both('/docs/v1'))?.text()
    expect(oldPage).toContain('/docs/v1/llms.txt')
    // The newer one answers that address.
    expect(oldPage).not.toContain('/openapi.json')
    const own = api({ docs: { path: '/docs/v1', openapi: '/openapi-v1.json' } })
    expect(await (await get('/docs/v1', own))?.text()).toContain(
      '<a href="/openapi-v1.json">OpenAPI</a>',
    )
  })
})

it('takes scopes as a list or with texts', () => {
  expect(spec.scopes).toEqual(['books:read', 'books:write'])
  expect(spec.scopeTexts['books:read']).toBe('See your books')
})
