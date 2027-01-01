import { procedure, router } from '@ts-pf/contract'
import { createToolkit } from '@ts-pf/mcp'
import { createImplementer } from '@ts-pf/server'
import { z } from 'zod'
import {
  type Credential,
  createPublicApi,
  type PublicApiOptions,
  publicApiSpec,
} from '../src/index.js'
import { expose } from '../src/meta.js'

export const url = 'https://connect.example.com'

const Book = z
  .object({ id: z.string(), title: z.string() })
  .meta({ id: 'Book' })

export const contract = router({
  books: router({
    list: procedure.output(z.object({ items: z.array(Book) })).meta(
      expose({
        scope: 'books:read',
        effect: 'read',
        description: 'The books on the shelf.',
      }),
    ),
    rename: procedure
      .input(z.object({ id: z.string(), title: z.string() }))
      .output(Book)
      .errors({ NO_SUCH_BOOK: { status: 404 } })
      .meta(
        expose({
          scope: 'books:write',
          effect: 'write',
          description: 'Gives a book another title.',
          aliases: ['retitle'],
        }),
      ),
  }),
  secret: procedure.output(z.object({ ok: z.boolean() })).meta(
    expose({
      scope: 'books:write',
      effect: 'read',
      description: 'For ourselves.',
      hidden: true,
    }),
  ),
})

export const spec = publicApiSpec(contract, {
  title: 'Shelf',
  name: 'shelf',
  version: '2.3',
  description: 'Read and change a shelf.',
  scopes: ['books:read', 'books:write'],
})

export type Person = Credential & { readonly userId: string }
export type Ctx = { readonly credential: Person; readonly shelf: string }

export const handled: { path: string; ctx: Ctx }[] = []

const impl = createImplementer(contract).$context<Ctx>()
export const app = impl.router({
  books: {
    list: impl.books.list.handler(({ context }) => {
      handled.push({ path: 'books.list', ctx: context })
      return { items: [{ id: '1', title: `${context.credential.userId}'s` }] }
    }),
    rename: impl.books.rename.handler(({ input, context, errors }) => {
      handled.push({ path: 'books.rename', ctx: context })
      if (input.id === 'none') throw errors.NO_SUCH_BOOK()
      if (input.id === 'bug') throw new Error('the database said: secret')
      return input
    }),
  },
  secret: impl.secret.handler(() => ({ ok: true })),
})

export const toolkit = createToolkit(contract).$context<Ctx>()

const people: Record<string, Person> = {
  reader: { userId: 'bea', clientId: 'app', scopes: ['books:read'] },
  writer: { userId: 'bea', scopes: ['books:read', 'books:write'] },
  stale: {
    userId: 'bea',
    scopes: ['books:read'],
    expiresAt: new Date(Date.now() - 1000),
  },
  undated: {
    userId: 'bea',
    scopes: ['books:read'],
    expiresAt: new Date('never'),
  },
}

export function api(
  overrides: Partial<PublicApiOptions<typeof contract, Ctx>> = {},
) {
  return createPublicApi(app, {
    spec,
    url,
    verifyToken: async (token) => {
      if (token === 'broken') throw new Error('the database said: secret')
      return people[token] ?? null
    },
    context: ({ credential }) => ({ shelf: `shelf of ${credential.userId}` }),
    ...overrides,
  })
}

/** Asks with a token, and returns what came back. */
export async function ask(
  { fetch }: ReturnType<typeof api>,
  path: string,
  options: { token?: string; input?: unknown; body?: unknown } = {},
) {
  const headers = new Headers()
  headers.set('content-type', 'application/json')
  headers.set('accept', 'application/json, text/event-stream')
  if (options.token) headers.set('authorization', `Bearer ${options.token}`)
  const response = await fetch(
    new Request(`${url}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(options.body ?? { input: options.input }),
    }),
  )
  if (!response) throw new Error(`${path} is not served`)
  return response
}
