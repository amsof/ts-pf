import { procedure, router } from '@ts-pf/contract'
import { docs } from '@ts-pf/docs'
import { createImplementer } from '@ts-pf/server'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  all,
  bindTools,
  createToolkit,
  describeTools,
  type McpToolReference,
} from '../src/index.js'
import { app, type Ctx, contract } from './fixture.js'

const tk = createToolkit(contract).$context<Ctx>()
const names = (tools: McpToolReference[]) => tools.map(({ name }) => name)

describe('describeTools', () => {
  it('lists what a client lists, with the procedure of each tool', async () => {
    const toolset = tk.$toolset({
      tools: {
        find_user: tk.user.find
          .title('Find a user')
          .describe('One user.')
          .inject({ tenantId: ({ context }) => context.tenantId }),
        report: tk.$tool({
          title: 'Report',
          description: 'A report.',
          effect: 'read',
          input: z.object({ year: z.number() }),
          run: () => null,
        }),
      },
      hosts: {
        admin: tk.$host({ description: 'Admin.', tools: all(tk.admin) }),
      },
    })
    const described = describeTools(toolset)
    expect(described[0]).toMatchObject({
      name: 'find_user',
      title: 'Find a user',
      description: 'One user.',
      path: 'user.find',
      inputSchema: { properties: { id: { type: 'string' } }, required: ['id'] },
    })
    expect(described[1]).toMatchObject({ title: 'Report', path: '' })

    const listed = described.flatMap(({ path, through, ...definition }) =>
      through ? [] : [definition],
    )
    const tools = bindTools(toolset, {
      app,
      context: () => ({ tenantId: 't', tenantNo: 1 }),
    })
    expect(listed).toEqual(await tools.list())
    expect(
      described.flatMap(({ name, path, through }) =>
        through ? [{ name, path, through }] : [],
      ),
    ).toEqual([
      {
        name: 'admin_purge',
        path: 'admin.purge',
        through: 'call_admin_operations_capability',
      },
      {
        name: 'admin_flags',
        path: 'admin.flags',
        through: 'call_admin_operations_capability',
      },
    ])
  })

  it('leaves out what not everybody may see', () => {
    const staff = () => true
    const described = describeTools(
      tk.$toolset({
        tools: {
          ping: tk.user.ping,
          gated: tk.user.find.visible(staff),
          secret: tk.user.secret,
        },
        hosts: {
          admin: tk.$host({
            description: 'Admin.',
            split: false,
            tools: [
              { flags: tk.admin.flags, purge: tk.admin.purge.visible(staff) },
            ],
          }),
          staff: tk.$host({
            description: 'Staff.',
            visible: staff,
            tools: all(tk.team),
          }),
        },
      }),
    )
    expect(names(described)).toEqual([
      'ping',
      'get_admin_capabilities',
      'call_admin_capability',
      'flags',
    ])
    expect(JSON.stringify(described)).not.toMatch(/purge|staff/i)
  })
})

it('takes a title from docs(), and .title() over it', async () => {
  const titled = router({
    a: procedure.meta(docs({ title: 'From the contract' })),
    b: procedure,
  })
  const kit = createToolkit(titled)
  const toolset = kit.$toolset({
    tools: { a: kit.a, a2: kit.a.title('My own'), b: kit.b },
  })
  const impl = createImplementer(titled)
  const tools = bindTools(toolset, {
    app: impl.router({
      a: impl.a.handler(() => 1),
      b: impl.b.handler(() => 1),
    }),
    context: () => ({}),
  })
  const list = await tools.list()
  expect(list.map(({ title }) => title)).toEqual([
    'From the contract',
    'My own',
    undefined,
  ])
  expect(list[2]).not.toHaveProperty('title')
})
