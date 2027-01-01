import { procedure, router } from '@ts-pf/contract'
import { docs } from '@ts-pf/docs'
import { createImplementer } from '@ts-pf/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { audit, bindTools, createToolkit, type Toolset } from '../src/index.js'
import { mcp } from '../src/meta.js'

const meta = (retryKey: string) => ({
  ...docs({ description: 'Post a message' }),
  ...mcp({ effect: 'write', retryKey }),
})
const message = z.object({ id: z.string(), text: z.string() })

const contract = router({
  post: procedure.input(message).output(z.string()).meta(meta('id')),
  optional: procedure.input(message.partial({ id: true })).meta(meta('id')),
  misspelled: procedure.input(message).meta(meta('ID')),
  union: procedure
    .input(z.union([message, z.object({ id: z.string(), fileId: z.string() })]))
    .meta(meta('id')),
  halfUnion: procedure
    .input(z.union([message, z.object({ fileId: z.string() })]))
    .meta(meta('id')),
  read: procedure
    .input(message.partial({ id: true }))
    .meta({ ...meta('id'), ...mcp({ effect: 'read', retryKey: 'id' }) }),
  both: procedure
    .input(z.intersection(message, z.object({ room: z.string() })))
    .meta(meta('id')),
})

const posted = new Map<string, string>()
const impl = createImplementer(contract)
const app = impl.router({
  post: impl.post.handler(({ input }) => {
    posted.set(input.id, input.text)
    return input.id
  }),
  optional: impl.optional.handler(() => undefined),
  misspelled: impl.misspelled.handler(() => undefined),
  union: impl.union.handler(() => undefined),
  halfUnion: impl.halfUnion.handler(() => undefined),
  read: impl.read.handler(() => undefined),
  both: impl.both.handler(() => undefined),
})

const tk = createToolkit(contract)
let made = 0
const hidden = tk.post.inject({ id: () => `made-${++made}` })

const unasked = (tool: string, key = 'id') => ({
  level: 'error',
  tool,
  message: expect.stringContaining(`retry key "${key}" is not a required`),
})

async function hintsOf(toolset: Toolset<typeof contract, {}, string>) {
  const bound = bindTools(toolset, { app, context: () => ({}) })
  const list = await bound.list()
  return Object.fromEntries(
    list.map(({ name, annotations }) => [name, annotations.idempotentHint]),
  )
}

describe('retryKey', () => {
  beforeEach(() => posted.clear())

  it('tells clients that a tool which asks for the key can be repeated', async () => {
    const tools = { post: tk.post, union: tk.union, both: tk.both }

    expect(await hintsOf(tk.$toolset({ tools }))).toEqual({
      post: true,
      union: true,
      both: true,
    })
    expect(
      audit([tk.$toolset({ tools })]).filter((f) => f.level === 'error'),
    ).toEqual([])
  })

  it('claims nothing, and audit() fails, when the model is not asked for it', async () => {
    const tools = {
      hidden,
      reshaped: tk.post.input(z.object({ text: z.string() }), ({ text }) => ({
        id: 'made',
        text,
      })),
      optional: tk.optional,
      misspelled: tk.misspelled,
      renamedKey: tk.post.input(
        z.object({ messageId: z.string(), text: z.string() }),
        ({ messageId, text }) => ({ id: messageId, text }),
      ),
      halfUnion: tk.halfUnion,
    }

    expect(Object.values(await hintsOf(tk.$toolset({ tools })))).toEqual(
      Array.from({ length: 6 }, () => undefined),
    )
    expect(
      audit([tk.$toolset({ tools })]).filter((f) => f.level === 'error'),
    ).toEqual([
      unasked('hidden'),
      unasked('reshaped'),
      unasked('optional'),
      unasked('misspelled', 'ID'),
      unasked('renamedKey'),
      unasked('halfUnion'),
    ])
  })

  it('means nothing on a read tool', async () => {
    const toolset = tk.$toolset({ tools: { read: tk.read } })

    expect(await hintsOf(toolset)).toEqual({ read: undefined })
    expect(audit([toolset]).filter((f) => f.level === 'error')).toEqual([])
  })

  it('checks the tools inside a host, whose call tool claims nothing', async () => {
    const host = (tools: { post: typeof tk.post | typeof hidden }) =>
      tk.$toolset({
        tools: {},
        hosts: { chat: tk.$host({ description: 'Chat', tools }) },
      })

    expect(Object.values(await hintsOf(host({ post: tk.post })))).toEqual([
      undefined,
      undefined,
    ])
    expect(
      audit([host({ post: hidden })]).filter((f) => f.level === 'error'),
    ).toHaveLength(1)
  })

  it('keeps the hint when .input() still asks for the key', async () => {
    const renamed = tk.post.input(
      z.object({ id: z.string(), words: z.string() }),
      ({ id, words }) => ({ id, text: words }),
    )

    expect(await hintsOf(tk.$toolset({ tools: { renamed } }))).toEqual({
      renamed: true,
    })
  })

  it('a repeated call adds one thing with the key asked for, two with it injected', async () => {
    const bound = bindTools(tk.$toolset({ tools: { post: tk.post, hidden } }), {
      app,
      context: () => ({}),
    })

    await bound.call('post', { id: 'm1', text: 'Hi' })
    await bound.call('post', { id: 'm1', text: 'Hi' })
    expect(posted.size).toBe(1)

    posted.clear()
    await bound.call('hidden', { text: 'Hi' })
    await bound.call('hidden', { text: 'Hi' })
    expect(posted.size).toBe(2)
  })
})
