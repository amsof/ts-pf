import { procedure, router } from '@ts-pf/contract'
import { docs, getDocs } from '@ts-pf/docs'
import { mcp } from '@ts-pf/mcp/meta'
import { stream } from '@ts-pf/stream'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'
import { publicApiSpec } from '../src/index.js'
import { expose, scopeOf } from '../src/meta.js'
import { contract, spec, url } from './fixture.js'

const options = {
  title: 'Shelf',
  name: 'shelf',
  version: '1.0',
  description: 'A shelf.',
  scopes: ['books:read'],
}

describe('expose()', () => {
  it('is docs(), mcp() and the scope in one', () => {
    const meta = expose({
      scope: 'books:read',
      effect: 'read',
      description: 'The books.',
      tags: ['shelf'],
      retryKey: 'id',
      aliases: ['library'],
    })
    expect(meta).toEqual({
      ...docs({ description: 'The books.', tags: ['shelf'] }),
      ...mcp({ effect: 'read', retryKey: 'id', aliases: ['library'] }),
      access: { scope: 'books:read' },
    })
    expect(getDocs(meta)?.description).toBe('The books.')
    expect(scopeOf(meta)).toBe('books:read')
    expectTypeOf(meta.mcp.effect).toEqualTypeOf<'read'>()
    expectTypeOf(meta.access.scope).toEqualTypeOf<'books:read'>()
  })
})

describe('publicApiSpec()', () => {
  it('names every procedure that is not ready', () => {
    const unready = router({
      bare: procedure,
      typo: procedure.meta(
        expose({ scope: 'book:read', effect: 'read', description: 'x' }),
      ),
      blank: procedure.meta(
        expose({ scope: 'books:read', effect: 'read', description: ' ' }),
      ),
      hidden: procedure.meta(docs({ hidden: true, description: 'x' })),
      live: procedure
        .output(stream(z.number()))
        .meta(
          expose({ scope: 'books:read', effect: 'read', description: 'x' }),
        ),
    })
    expect(() => publicApiSpec(unready, options)).toThrow(
      'bare (no scope, no effect, no description); typo (unknown scope "book:read"); blank (no description); hidden (no scope, no effect); live (a stream, which a public API does not serve)',
    )
  })

  it.each([
    [{ version: 'v1' }, 'is not MAJOR.MINOR'],
    [{ scopes: ['books read'] }, 'is not an OAuth scope'],
  ])('refuses %o', (wrong, message) => {
    expect(() => publicApiSpec(router({}), { ...options, ...wrong })).toThrow(
      message,
    )
  })

  it('lists what is not hidden, with the answers every call can get', () => {
    expect(spec.prefix).toBe('/v2')
    expect(spec.catalog.procedures.map(({ href }) => href)).toEqual([
      '/v2/books/list',
      '/v2/books/rename',
    ])
    expect(
      spec.catalog.procedures.map(({ errors }) => errors.map((e) => e.code)),
    ).toEqual([
      ['UNAUTHORIZED', 'MISSING_SCOPE'],
      ['UNAUTHORIZED', 'MISSING_SCOPE', 'NO_SUCH_BOOK'],
    ])
  })

  it('publishes what it sends, whatever the contract says about it', () => {
    const meta = expose({
      scope: 'books:read',
      effect: 'read',
      description: 'x',
    })
    const mixed = publicApiSpec(
      router({
        own: procedure
          .errors({ Refused: { status: 418, data: z.object({}) } })
          .meta(meta),
        bare: procedure.meta(meta),
      }),
      { ...options, codes: { missingScope: 'Refused' } },
    )
    const [own, bare] = mixed.catalog.procedures
    expect(own?.errors).toEqual(bare?.errors)
    expect(() => mixed.openapi(url)).not.toThrow()
  })

  it('adds your OpenAPI options to its own', () => {
    const schemas = (more: object) =>
      Object.keys(
        publicApiSpec(contract, {
          ...options,
          scopes: ['books:read', 'books:write'],
          openapi: more,
        }).openapi(url).components?.schemas ?? {},
      )
    expect(schemas({ protocolErrors: true })).toEqual(schemas({}))
  })

  it('writes an OpenAPI document that says which scope each call needs', () => {
    const document = spec.openapi(url)
    expect(document.info).toMatchObject({ title: 'Shelf API', version: '2.3' })
    expect(document.info.description).toMatch(
      /^Read and change a shelf\. Send .* 401 `UNAUTHORIZED`\.$/,
    )
    expect(document.servers).toEqual([{ url }])
    expect(document.components).toHaveProperty('securitySchemes.accessToken', {
      type: 'http',
      scheme: 'bearer',
    })
    expect(document.paths['/v2/books/rename']?.post).toMatchObject({
      security: [{ accessToken: ['books:write'] }],
    })
    expect(JSON.stringify(spec.openapi(url))).toBe(JSON.stringify(document))
  })

  it('keeps the contract’s type', () => {
    expectTypeOf(spec.contract).toEqualTypeOf<typeof contract>()
  })
})
