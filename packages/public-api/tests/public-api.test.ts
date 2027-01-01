import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client'
import { createClient } from '@ts-pf/client'
import { FetchLink } from '@ts-pf/client-http'
import type { ContractClient } from '@ts-pf/contract'
import { all } from '@ts-pf/mcp'
import { type CallInterceptor, createImplementer } from '@ts-pf/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { PublicApi } from '../src/index.js'
import { createPublicApi } from '../src/index.js'
import {
  api,
  app,
  ask,
  type Ctx,
  type contract,
  handled,
  contract as published,
  spec,
  toolkit,
  url,
} from './fixture.js'

const closers: (() => Promise<void>)[] = []
beforeEach(() => {
  handled.length = 0
})
afterEach(async () => {
  for (const close of closers.splice(0)) await close()
  vi.restoreAllMocks()
})

/** A real MCP client of `/mcp`. */
async function connect({ fetch }: PublicApi, token: string) {
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: async (input, init) =>
        (await fetch(new Request(input, init))) ?? Response.error(),
    }),
  )
  closers.push(() => client.close())
  return {
    instructions: () => client.getInstructions(),
    names: async () => (await client.listTools()).tools.map((t) => t.name),
    call: async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args })
      const [content] = result.content as { text: string }[]
      return { isError: result.isError === true, text: content?.text ?? '' }
    },
  }
}

describe('/v2', () => {
  it('answers a typed client with a token', async () => {
    const { fetch } = api()
    const client: ContractClient<typeof contract> = createClient(
      new FetchLink({
        url: `${url}/v2`,
        headers: { authorization: 'Bearer reader' },
        fetch: async (input, init) =>
          (await fetch(new Request(input, init))) ?? Response.error(),
      }),
    )
    expect(await client.books.list()).toEqual({
      items: [{ id: '1', title: "bea's" }],
    })
    expect(handled[0]?.ctx).toMatchObject({
      shelf: 'shelf of bea',
      credential: { userId: 'bea', clientId: 'app', scopes: ['books:read'] },
    })
  })

  it.each([undefined, 'unknown', 'stale', 'undated'])(
    'refuses the token %s, before it says what exists',
    async (token) => {
      for (const path of ['/v2/books/list', '/v2/nothing/here']) {
        const response = await ask(api(), path, token ? { token } : {})
        expect(response.status).toBe(401)
        expect(response.headers.get('www-authenticate')).toBe(
          `Bearer resource_metadata="${url}/.well-known/oauth-protected-resource/mcp"`,
        )
        expect(response.headers.get('x-ts-pf-protocol')).toBe('1')
        expect(await response.json()).toMatchObject({
          ok: false,
          error: { code: 'UNAUTHORIZED' },
        })
      }
      expect(handled).toEqual([])
    },
  )

  it('refuses what the person did not allow, hidden procedures too', async () => {
    for (const path of ['/v2/books/rename', '/v2/secret']) {
      const response = await ask(api(), path, {
        token: 'reader',
        input: { id: '1', title: 'x' },
      })
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({
        ok: false,
        error: {
          code: 'MISSING_SCOPE',
          message: 'This needs the books:write permission',
          data: { scope: 'books:write' },
        },
      })
    }
    expect(handled).toEqual([])
    expect((await ask(api(), '/v2/secret', { token: 'writer' })).status).toBe(
      200,
    )
  })

  it('refuses a body over the limit', async () => {
    const response = await ask(api({ maxBodySize: 100 }), '/v2/books/rename', {
      token: 'writer',
      input: { id: '1', title: 'x'.repeat(200) },
    })
    expect(response.status).toBe(413)
  })
})

describe('/mcp', () => {
  it('lists a tool per procedure, and only what the person allowed', async () => {
    const shelf = api({ mcp: { instructions: 'Be kind to books.' } })
    const reader = await connect(shelf, 'reader')
    expect(reader.instructions()).toBe('Be kind to books.')
    expect(await reader.names()).toEqual(['books_list'])
    expect((await reader.call('books_list')).text).toContain("bea's")
    await expect(
      reader.call('books_rename', { id: '1', title: 'x' }),
    ).rejects.toThrow()

    const writer = await connect(shelf, 'writer')
    expect(await writer.names()).toEqual(['books_list', 'books_rename'])
    expect(handled.map(({ path }) => path)).toEqual(['books.list'])
  })

  it('sends an app without a token to the metadata', async () => {
    const response = await ask(api(), '/mcp', { token: 'unknown' })
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toContain(
      `resource_metadata="${url}/.well-known/oauth-protected-resource/mcp"`,
    )
  })

  it('lists a tool of your own toolset only when its scope is allowed', async () => {
    const shelf = api({
      mcp: { toolset: toolkit.$toolset({ tools: all(toolkit.books) }) },
    })
    const reader = await (await connect(shelf, 'reader')).names()
    const writer = await (await connect(shelf, 'writer')).names()
    expect(reader).toEqual(['books_list'])
    expect(writer).toContain('books_rename')
  })

  it('takes a toolset of your own, and checks each call a tool makes', async () => {
    const toolset = toolkit.$toolset({
      tools: {
        shelf_tidy: toolkit.$tool({
          description: 'Renames the first book.',
          effect: 'write',
          input: z.object({}),
          run: ({ call }) => call.books.rename({ id: '1', title: 'Tidy' }),
        }),
      },
      hosts: {
        books: toolkit.$host({
          description: 'The shelf.',
          tools: all(toolkit.books),
        }),
      },
    })
    const shelf = api({ mcp: { toolset } })
    const reader = await connect(shelf, 'reader')
    expect(await reader.names()).toEqual([
      'shelf_tidy',
      'get_books_query_capabilities',
      'call_books_query_capability',
    ])
    expect(await reader.call('shelf_tidy')).toEqual({
      isError: true,
      text: expect.stringContaining('MISSING_SCOPE'),
    })
    expect(handled).toEqual([])
    const writer = await connect(shelf, 'writer')
    expect((await writer.call('shelf_tidy')).text).toContain('Tidy')
  })
})

describe('both doors', () => {
  it('answer 500, never 401, when the token can’t be checked', async () => {
    const onError = vi.fn()
    for (const path of ['/v2/books/list', '/mcp']) {
      const response = await ask(api({ onError }), path, { token: 'broken' })
      expect(response.status).toBe(500)
      expect(response.headers.get('www-authenticate')).toBeNull()
      expect(await response.text()).not.toContain('secret')
    }
    expect(onError).toHaveBeenCalledTimes(2)
    expect(onError.mock.calls[0]?.[1]).toMatchObject({ path: [] })

    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    await ask(api(), '/v2/books/list', { token: 'broken' })
    expect(log).toHaveBeenCalledOnce()
  })

  it('report the same error for the same call', async () => {
    const onError = vi.fn()
    const shelf = api({ onError })
    const input = { id: 'bug', title: 'x' }
    await ask(shelf, '/v2/books/rename', { token: 'writer', input })
    const writer = await connect(shelf, 'writer')
    expect((await writer.call('books_rename', input)).text).not.toContain(
      'secret',
    )
    expect(
      onError.mock.calls.map(([error, { request, ...info }]) => [
        error.message,
        info,
        request instanceof Request,
      ]),
    ).toEqual([
      ['the database said: secret', { path: ['books', 'rename'] }, true],
      [
        'the database said: secret',
        { path: ['books', 'rename'], tool: 'books_rename' },
        true,
      ],
    ])
  })

  it('report a tool list that fails', async () => {
    const onError = vi.fn()
    const toolset = toolkit.$toolset({
      tools: {
        books_list: toolkit.books.list.visible(() => {
          throw new Error('no list')
        }),
      },
    })
    const response = await ask(api({ onError, mcp: { toolset } }), '/mcp', {
      token: 'reader',
      body: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    })
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('no list')
    expect(onError.mock.calls.map(([error]) => error.message)).toEqual([
      'no list',
    ])
  })

  it('run your interceptors around the scope check', async () => {
    const seen: string[] = []
    const watch: CallInterceptor = async ({ path, next }) => {
      try {
        return await next()
      } catch (error) {
        seen.push(`${path.join('.')} ${(error as { code: string }).code}`)
        throw error
      }
    }
    await ask(api({ interceptors: [watch] }), '/v2/books/rename', {
      token: 'reader',
      input: { id: '1', title: 'x' },
    })
    expect(seen).toEqual(['books.rename MISSING_SCOPE'])
  })

  it('never let the context replace the credential', async () => {
    const shelf = api({
      context: () =>
        ({ shelf: 's', credential: { scopes: ['books:write'] } }) as never,
    })
    const response = await ask(shelf, '/v2/books/rename', {
      token: 'reader',
      input: { id: '1', title: 'x' },
    })
    expect(response.status).toBe(403)
  })
})

describe('the documents', () => {
  const get = (path: string, shelf = api()) =>
    shelf.fetch(new Request(`${url}${path}`))

  it('need no token', async () => {
    expect(await (await get('/openapi.json'))?.json()).toEqual(
      JSON.parse(JSON.stringify(spec.openapi(url))),
    )
    for (const path of ['', '/mcp']) {
      const response = await get(`/.well-known/oauth-protected-resource${path}`)
      expect(response?.headers.get('access-control-allow-origin')).toBe('*')
      expect(await response?.json()).toEqual({
        resource: `${url}/mcp`,
        authorization_servers: [url],
        scopes_supported: ['books:read', 'books:write'],
        bearer_methods_supported: ['header'],
        resource_name: 'Shelf',
      })
    }
  })

  it('name another server that gives out tokens', async () => {
    const shelf = api({ authorizationServers: ['https://login.example.com'] })
    const response = await get('/.well-known/oauth-protected-resource', shelf)
    expect(await response?.json()).toMatchObject({
      authorization_servers: ['https://login.example.com'],
    })
  })
})

it('leaves every other address to you', async () => {
  const { fetch } = api()
  for (const path of ['/', '/oauth/token', '/v1/books/list', '/v2', '/mcp/x']) {
    const request = new Request(`${url}${path}`, { method: 'POST', body: 'x' })
    expect(await fetch(request)).toBeNull()
    expect(request.bodyUsed).toBe(false)
  }
})

it('is served at an origin', () => {
  expect(() => api({ url: `${url}/` })).toThrow('is not an origin')
})

it('asks for the context the handlers need', () => {
  const options = { spec, url, verifyToken: () => null }
  // @ts-expect-error `context` is missing
  expect(() => createPublicApi(app, options)).not.toThrow()
})

describe('answers', () => {
  const impl = createImplementer(published).$context<Ctx>()
  const loose = (answer: unknown) =>
    createPublicApi(
      impl.router({
        books: {
          list: impl.books.list.handler(() => answer as never),
          rename: impl.books.rename.handler(({ input }) => input),
        },
        secret: impl.secret.handler(({ context }) => {
          const { resHeaders } = context as { resHeaders?: Headers }
          resHeaders?.set('retry-after', '60')
          return { ok: resHeaders !== undefined }
        }),
      }),
      {
        spec,
        url,
        verifyToken: async () => ({ userId: 'bea', scopes: [...spec.scopes] }),
        context: () => ({ shelf: '' }),
        onError: () => {},
      },
    )

  it('leaves out what the contract does not name, in both doors', async () => {
    const doors = loose({ items: [{ id: '1', title: 'A', hash: 'inside' }] })

    const answer = await ask(doors, '/v2/books/list', { token: 'any' })
    const { text } = await (await connect(doors, 'any')).call('books_list')

    expect(await answer.json()).toMatchObject({
      output: { items: [{ id: '1', title: 'A' }] },
    })
    expect(text).toContain('"A"')
    expect(text).not.toContain('inside')
  })

  it('fails rather than send what breaks the contract', async () => {
    const doors = loose({ items: [{ id: 1, title: 'A' }] })

    const answer = await ask(doors, '/v2/books/list', { token: 'any' })
    const tool = await (await connect(doors, 'any')).call('books_list')

    expect(answer.status).toBe(500)
    expect(tool.isError).toBe(true)
  })

  it('lets a handler set a header on /v1', async () => {
    const answer = await ask(loose(null), '/v2/secret', { token: 'any' })

    expect(answer.headers.get('retry-after')).toBe('60')
    expect(await answer.json()).toMatchObject({ output: { ok: true } })
  })
})
