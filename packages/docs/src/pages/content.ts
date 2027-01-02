import type { ProtocolErrorCode } from '@ts-pf/protocol'
import type {
  CatalogError,
  CatalogProcedure,
  JsonSchema,
  ProcedureCatalog,
} from '../types.js'
import { isRecord } from './json-schema.js'
import {
  type Block,
  type Code,
  code,
  heading,
  type Inline,
  type Item,
  indexPath,
  list,
  type Page,
  type TopLink,
  text,
} from './model.js'
import { jsonSampleOf, sampleOf } from './samples.js'
import { jsonSchemaItems, schemaItems } from './schema-items.js'
import {
  claudeMcpAdd,
  curl,
  exportLines,
  mcpJson,
  pretty,
  serverName,
} from './snippets.js'

/** What a call does to data. */
export type DocsEffect = 'read' | 'write' | 'destructive'

/** An MCP tool as a client sees it. `describeTools()` in `@ts-pf/mcp` lists them. */
export type DocsTool = {
  readonly name: string
  readonly title?: string
  readonly description: string
  readonly inputSchema: JsonSchema
  readonly outputSchema?: JsonSchema
  readonly effect: DocsEffect
  /** The procedure it calls, such as `books.list`. `''` when it is not one. */
  readonly path: string
  /** The listed tool it is called through, when it is not listed itself. */
  readonly through?: string
}

export type DocsLink = {
  readonly label: string
  /** `https:`, `mailto:` or an address on the same origin (`/openapi.json`). */
  readonly href: string
}

export type DocsItem = { readonly name: string; readonly text?: string }

/** Text of your own on the first page. Plain text: only `` `code` `` is markup. */
export type DocsSection = {
  readonly title: string
  readonly text?: string
  readonly items?: readonly DocsItem[]
}

/** What a reader should know about a call that the catalog has no field for. */
export type DocsFacts = {
  readonly effect?: DocsEffect
  readonly permission?: string
  /** The input field that makes sending the call again safe. */
  readonly retryKey?: string
}

export type Content = {
  readonly title: string
  readonly description: string
  /** Where the pages are, such as `/docs`. */
  readonly path: string
  /** The origin of the API, or `''`. */
  readonly url: string
  readonly requestHeaders: Readonly<Record<string, string>>
  readonly areas: Readonly<Record<string, string>>
  readonly sections: readonly DocsSection[]
  readonly links: readonly DocsLink[]
  readonly openapi?: string
  readonly mcp?: {
    readonly url: string
    readonly name?: string
    readonly text?: string
    readonly tools: readonly DocsTool[]
  }
  factsOf(procedure: CatalogProcedure): DocsFacts
}

const EFFECTS: Record<DocsEffect, string> = {
  read: 'Only reads',
  write: 'Adds data',
  destructive: 'Changes or deletes data',
}

const PROTOCOL_ERROR_TEXTS: Record<keyof typeof ProtocolErrorCode, string> = {
  BAD_REQUEST: 'The request could not be read.',
  VALIDATION: 'The input does not fit. The data says where.',
  NOT_FOUND: 'There is no such call.',
  METHOD_NOT_ALLOWED: 'The request was not a POST.',
  PAYLOAD_TOO_LARGE: 'The body is too large.',
  INTERNAL: 'Something failed on the server.',
}

/** The pages: an overview, one for the MCP tools, and one per area (the first path segment). */
export function pagesOf(catalog: ProcedureCatalog, content: Content): Page[] {
  const shared = sharedErrors(catalog.procedures)
  const areas = areaPages(catalog, content, shared)
  const rest = content.mcp ? [toolsPage(catalog, content), ...areas] : areas
  return [overviewPage(catalog, content, shared, rest), ...rest]
}

/** The other two ways to use the API. In a list of areas nobody finds them. */
export function topLinks({ path, mcp, openapi }: Content): TopLink[] {
  return [
    ...(mcp
      ? [
          {
            label: 'MCP',
            href: `${path}/mcp`,
            markdown: `${path}/mcp.md`,
            note: `The same API as ${mcp.tools.length === 1 ? 'a tool' : `${mcp.tools.length} tools`} for AI apps, at \`${mcp.url}\``,
          },
        ]
      : []),
    ...(openapi
      ? [
          {
            label: 'OpenAPI',
            href: openapi,
            note: 'Every call in one document, for API tools and code generators. To look up a call, its page is much shorter',
          },
        ]
      : []),
  ]
}

function overviewPage(
  catalog: ProcedureCatalog,
  content: Content,
  shared: readonly CatalogError[],
  pages: readonly Page[],
): Page {
  const { description, sections, links } = content
  return {
    path: content.path,
    title: content.title,
    note: 'How to call it, and the errors every call can give',
    blocks: [
      ...(description ? [text(description.trim())] : []),
      heading(2, 'What is here'),
      list(
        pages.map(({ path, title, note, calls }) => ({
          head: [
            {
              label: title,
              page: path,
              ...(calls && { markdown: indexPath(path) }),
            },
          ],
          text: note,
        })),
      ),
      ...callingBlocks(catalog, content),
      ...sections.flatMap(sectionBlocks),
      heading(2, 'Errors', 'errors'),
      text(
        'Every call can give these. Branch on the code, not on the message, and keep a default branch: codes may be added.',
      ),
      list([
        ...shared.map(errorItem),
        ...catalog.protocolErrors.map((error) => ({
          ...errorItem(error),
          text: PROTOCOL_ERROR_TEXTS[
            error.code as keyof typeof ProtocolErrorCode
          ],
        })),
      ]),
      ...(links.length > 0
        ? [heading(2, 'More'), list(links.map((link) => ({ head: [link] })))]
        : []),
    ],
  }
}

function sectionBlocks({ title, text: body, items }: DocsSection): Block[] {
  return [
    heading(2, title),
    ...(body ? [text(body.trim())] : []),
    ...(items
      ? [
          list(
            items.map((item) => ({
              head: [{ code: item.name }],
              ...(item.text && { text: item.text }),
            })),
          ),
        ]
      : []),
  ]
}

function callingBlocks(
  { protocol, prefix = '' }: ProcedureCatalog,
  { url, requestHeaders }: Content,
): Block[] {
  const headers = headersOf(requestHeaders)
  const exports = exportLines(url, headers)
  return [
    heading(2, 'Making a call'),
    text(
      `Every call is a ${protocol.method} with a JSON body. What it takes goes in \`input\`; leave that out when it takes nothing.`,
    ),
    code(
      'Request',
      [
        `${protocol.method} ${url}${prefix}/<area>/<call>`,
        ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
        '',
        '{"input": {}}',
      ].join('\n'),
    ),
    text('The answer is one of these:'),
    code(
      'Answer',
      '{"ok": true, "output": ...}\n{"ok": false, "error": {"code": "...", "message": "...", "data": ...}}',
    ),
    ...(exports.length > 0
      ? [
          text(
            'Each call has a request to paste into a terminal. Set this there first:',
          ),
          code('Terminal', exports.join('\n'), 'sh'),
        ]
      : []),
  ]
}

function headersOf(
  requestHeaders: Content['requestHeaders'],
): Record<string, string> {
  return { 'content-type': 'application/json', ...requestHeaders }
}

function areaPages(
  catalog: ProcedureCatalog,
  content: Content,
  shared: readonly CatalogError[],
): Page[] {
  const areas = new Map<string, CatalogProcedure[]>()
  for (const procedure of catalog.procedures) {
    const [area = ''] = procedure.path
    areas.set(area, [...(areas.get(area) ?? []), procedure])
  }
  return [...areas].map(([area, procedures]) => {
    const path = areaPath(content, area)
    const title = Object.hasOwn(content.areas, area)
      ? content.areas[area] || words(area)
      : words(area)
    const basics = [
      'How to make a call, and the errors every call can give: ',
      { label: content.title, page: content.path },
      '.',
    ]
    return {
      path,
      title,
      note: procedures.map(callTitle).join(', '),
      blocks: [
        text(...basics),
        ...procedures.flatMap((procedure, index) => [
          heading(2, callTitle(procedure), procedure.key),
          ...callBlocks(procedure, catalog, content, {
            shared,
            before: procedures.slice(0, index).flatMap(({ errors }) => errors),
          }),
        ]),
      ],
      calls: procedures.map((procedure) => ({
        path: callPath(content, procedure),
        title: callTitle(procedure),
        note: callNote(procedure),
        blocks: [
          text(
            'Part of ',
            { label: title, page: path, markdown: indexPath(path) },
            '. ',
            ...basics,
          ),
          ...callBlocks(procedure, catalog, content, { shared, before: [] }),
        ],
      })),
    }
  })
}

function areaPath({ path }: Content, area: string): string {
  return `${path}/api/${encodeURIComponent(area)}`
}

/** A call that is an area by itself (`health`) has the address of the area. */
function callPath({ path }: Content, procedure: CatalogProcedure): string {
  return `${path}/api/${procedure.path.map(encodeURIComponent).join('/')}`
}

type KnownErrors = {
  /** Every call gives these: the first page has them. */
  readonly shared: readonly CatalogError[]
  /** Calls higher on the page give these, and showed a sample. */
  readonly before: readonly CatalogError[]
}

function callBlocks(
  procedure: CatalogProcedure,
  catalog: ProcedureCatalog,
  content: Content,
  known: KnownErrors,
): Block[] {
  const { docs, input, output, expand, href, key } = procedure
  const address = href ?? key
  const facts = content.factsOf(procedure)
  const inputItems = input ? schemaItems(input, 'input') : []
  const tools = toolsFor(procedure, content)
  return [
    {
      kind: 'text',
      parts: [{ code: `${catalog.protocol.method} ${address}` }],
      copy: { label: 'Copy address', value: `${content.url}${address}` },
    },
    ...(docs?.deprecated ? [text('Deprecated: do not build on it.')] : []),
    ...(callText(procedure) ? [text(callText(procedure))] : []),
    ...factBlocks(facts),
    {
      kind: 'sides',
      samples: sampleBlocks(procedure, content, facts, known),
      fields: [
        heading(3, 'Input'),
        fields(inputItems),
        heading(3, 'Output'),
        output ? fields(schemaItems(output, 'output')) : text('Not described.'),
        ...(expand
          ? [
              text(
                `Name any of these in \`${expand.key}\` to get them in full: ${Object.keys(expand.fields).join(', ')}.`,
              ),
            ]
          : []),
      ],
    },
    ...tools.flatMap((tool) => toolUseBlocks(tool, procedure, inputItems)),
  ]
}

/** The call to paste, what it gives back, and the errors that are its own. */
function sampleBlocks(
  procedure: CatalogProcedure,
  content: Content,
  { retryKey }: DocsFacts,
  { shared, before }: KnownErrors,
): Block[] {
  const { input, output, href } = procedure
  const sent = input && sampleOf(input)
  const got = output && sampleOf(output)
  const errors = procedure.errors.filter(
    (error) => !shared.some((common) => isSame(common, error)),
  )
  return [
    ...(href !== undefined && (!input || sent !== undefined)
      ? [
          code(
            'Request',
            curl({
              url: content.url,
              href,
              headers: headersOf(content.requestHeaders),
              body: input ? { input: sent } : {},
            }),
            'sh',
          ),
          ...(retryKey
            ? [
                text(
                  'Put in a new ',
                  { code: retryKey },
                  ' each time. The same one again counts as the same call.',
                ),
              ]
            : []),
        ]
      : []),
    ...(got === undefined
      ? []
      : [code('Answer', pretty({ ok: true, output: got }), 'json')]),
    ...(errors.length > 0
      ? [
          heading(3, 'Errors'),
          list(
            errors.map((error) => ({
              ...errorItem(error),
              ...(!before.some((other) => isSame(other, error)) && {
                code: errorSample(error),
              }),
            })),
          ),
        ]
      : []),
  ]
}

function errorSample({ code, message = code, data }: CatalogError): Code {
  const sample = data && sampleOf(data)
  const error = { code, message, ...(sample !== undefined && { data: sample }) }
  return {
    label: 'Answer',
    code: pretty({ ok: false, error }),
    language: 'json',
  }
}

function fields(items: readonly Item[]): Block {
  return items.length > 0 ? list(items) : text('Nothing.')
}

function factBlocks({ effect, permission, retryKey }: DocsFacts): Block[] {
  const parts: Inline[][] = [
    ...(effect ? [[`${EFFECTS[effect]}.`]] : []),
    ...(permission ? [['Permission: ', { code: permission }, '.']] : []),
    ...(retryKey
      ? [['Safe to send again with the same ', { code: retryKey }, '.']]
      : []),
  ]
  if (parts.length === 0) return []
  return [
    text(
      ...parts.flatMap((part, index) => (index > 0 ? [' ', ...part] : part)),
    ),
  ]
}

function errorItem({ code, status, message, data }: CatalogError): Item {
  const items = data ? schemaItems(data, 'output') : []
  return {
    head: [{ code }, ...(status === undefined ? [] : [` ${status}`])],
    ...(message && { text: message }),
    ...(items.length > 0 && { items }),
  }
}

/** A call's tool, with what differs: a tool can have its own text, and ask for other input. */
function toolUseBlocks(
  tool: DocsTool,
  procedure: CatalogProcedure,
  inputItems: readonly Item[],
): Block[] {
  const toolItems = jsonSchemaItems(tool.inputSchema, 'input')
  const sameInput = isSame(toolItems, inputItems)
  return [
    heading(3, 'MCP tool'),
    toolLine(tool, sameInput ? '. It takes the same input.' : '.'),
    ...(tool.description.trim() === callText(procedure)
      ? []
      : [text(tool.description.trim())]),
    ...(sameInput ? [] : toolInputBlocks(tool, toolItems)),
    ...toolResultBlocks(tool),
  ]
}

function toolName({ name, through }: DocsTool): Inline[] {
  return through
    ? [{ code: name }, ', called through ', { code: through }]
    : [{ code: name }]
}

function toolLine(tool: DocsTool, rest: string): Block {
  return {
    kind: 'text',
    parts: [...toolName(tool), rest],
    copy: { label: 'Copy name', value: tool.name },
  }
}

function toolInputBlocks(
  { inputSchema }: DocsTool,
  items: readonly Item[],
): Block[] {
  const sample = jsonSampleOf(inputSchema)
  return items.length > 0
    ? [
        text('The tool takes:'),
        list(items),
        ...(isRecord(sample) && Object.keys(sample).length > 0
          ? [code('Arguments', pretty(sample), 'json')]
          : []),
      ]
    : [text('The tool takes nothing.')]
}

function toolResultBlocks({ outputSchema }: DocsTool): Block[] {
  return outputSchema
    ? [
        text('The tool gives back:'),
        list(jsonSchemaItems(outputSchema, 'output')),
      ]
    : []
}

function toolsPage({ procedures }: ProcedureCatalog, content: Content): Page {
  const { url = '', text: body, tools = [] } = content.mcp ?? {}
  const name = serverName(content.mcp?.name ?? content.title)
  const callOf = (tool: DocsTool) =>
    procedures.find((procedure) => calls(tool, procedure))
  const own = tools.filter((tool) => !callOf(tool))
  return {
    path: `${content.path}/mcp`,
    title: 'MCP tools',
    note: 'How to connect an AI app, and the tools it gets',
    blocks: [
      text(
        'AI apps such as Claude and ChatGPT use the same API as tools. Add this address to the app as a remote MCP server:',
      ),
      code('Address', url),
      ...(body ? [text(body.trim())] : []),
      heading(2, 'Claude Code'),
      code('Terminal', claudeMcpAdd(name, url), 'sh'),
      text('Or for everyone who works on a project, in a file at its root:'),
      code('.mcp.json', mcpJson(name, url), 'json'),
      heading(2, 'Tools'),
      list(tools.map((tool) => toolItem(tool, callOf(tool), content))),
      ...own.flatMap((tool) => [
        heading(2, tool.title ?? tool.name, tool.name),
        toolLine(tool, `. ${EFFECTS[tool.effect]}.`),
        ...(tool.description ? [text(tool.description.trim())] : []),
        ...toolInputBlocks(tool, jsonSchemaItems(tool.inputSchema, 'input')),
        ...toolResultBlocks(tool),
      ]),
    ],
  }
}

function toolItem(
  tool: DocsTool,
  procedure: CatalogProcedure | undefined,
  content: Content,
): Item {
  const label = tool.title ?? (procedure ? callTitle(procedure) : 'Details')
  const [area = ''] = procedure?.path ?? []
  const link = procedure
    ? {
        label,
        page: areaPath(content, area),
        id: procedure.key,
        markdown: `${callPath(content, procedure)}.md`,
      }
    : { label, page: `${content.path}/mcp`, id: tool.name }
  return { head: [...toolName(tool), ' ', link], text: EFFECTS[tool.effect] }
}

function toolsFor(procedure: CatalogProcedure, { mcp }: Content): DocsTool[] {
  return mcp?.tools.filter((tool) => calls(tool, procedure)) ?? []
}

function calls(tool: DocsTool, { path }: CatalogProcedure): boolean {
  return tool.path === path.join('.')
}

/** What every procedure declares in the same words is said once, on the first page. */
function sharedErrors([
  first,
  ...others
]: readonly CatalogProcedure[]): CatalogError[] {
  if (!first || others.length === 0) return []
  return first.errors.filter((error) =>
    others.every(({ errors }) => errors.some((other) => isSame(other, error))),
  )
}

function callTitle({ docs, path }: CatalogProcedure): string {
  return docs?.title ?? path.join('.')
}

function callText({ docs }: CatalogProcedure): string {
  return (docs?.description ?? docs?.summary ?? '').trim()
}

const NOTE_LENGTH = 120

/** Enough to tell a call from the others: its summary, or how its description starts. */
function callNote({ docs }: CatalogProcedure): string {
  const words = (docs?.summary?.trim() || docs?.description || '')
    .replace(/\s+/g, ' ')
    .trim()
  const [sentence] = words.split(/(?<=[.!?]) (?!\p{Ll})/u, 1)
  const note = sentence ?? ''
  const short =
    note.length <= NOTE_LENGTH
      ? note.replace(/\.$/, '')
      : `${note.slice(0, NOTE_LENGTH).replace(/ [^ ]*$/, '')} …`
  return docs?.deprecated ? `Deprecated. ${short}`.trim() : short
}

/** `memberRoles` → `Member roles`. */
function words(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
