/** Commands and settings to paste. Whatever comes from a contract is quoted here. */

/** `<access token>` in a header, as the variable `ACCESS_TOKEN`. */
const PLACEHOLDER = /<([^<>]+)>/

export type ApiRequest = {
  /** The origin, or `''` when it is not known: then the variable `API_URL`. */
  readonly url: string
  /** The path of the call, such as `/rpc/books/list`. */
  readonly href: string
  readonly headers: Readonly<Record<string, string>>
  readonly body: unknown
}

export function curl({ url, href, headers, body }: ApiRequest): string {
  const address = url ? shellWord(url + href) : `"$API_URL"${shellWord(href)}`
  return [
    `curl ${address}`,
    ...Object.entries(headers).map(
      ([name, value]) => `-H ${headerWord(`${name}: ${value}`)}`,
    ),
    `-d ${quoted(json(body))}`,
  ].join(' \\\n  ')
}

/** What to set in the terminal before `curl()`'s commands work. */
export function exportLines(
  url: string,
  headers: Readonly<Record<string, string>>,
): string[] {
  const names = Object.values(headers).flatMap((value) =>
    placeholderParts(value).filter((_, index) => index % 2 === 1),
  )
  return [
    ...(url ? [] : ["export API_URL='<origin>'"]),
    ...[...new Set(names)].map(
      (name) => `export ${variable(name)}=${quoted(`<${name}>`)}`,
    ),
  ]
}

/** A name that the setup of a client takes: `Shelf API 1.4` → `shelf-api-1-4`. */
export function serverName(text: string): string {
  const name = text.replace(/[^A-Za-z0-9_]+/g, '-').replace(/^-|-$/g, '')
  return name.toLowerCase() || 'api'
}

export function claudeMcpAdd(name: string, url: string): string {
  return `claude mcp add --transport http ${name} ${shellWord(url)}`
}

export function mcpJson(name: string, url: string): string {
  return pretty({ mcpServers: { [name]: { type: 'http', url } } })
}

export const pretty = (value: unknown) => JSON.stringify(value, null, 2)

/** On one line when it is short. */
function json(value: unknown): string {
  // A line break inside a text is `\n` in JSON, so these are between values.
  const line = JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ')
  return line.length <= 90 ? line : pretty(value)
}

/** In double quotes where a variable has to be filled in. */
function headerWord(header: string): string {
  const parts = placeholderParts(header)
  if (parts.length === 1) return quoted(header)
  const text = parts.map((part, index) => {
    if (index % 2 === 0) return part.replace(/["\\$`]/g, '\\$&')
    const name = variable(part)
    // What follows must not be read as more of the name.
    return /^\w/.test(parts[index + 1] ?? '') ? `\${${name}}` : `$${name}`
  })
  return `"${text.join('')}"`
}

/** Text and placeholder names in turn. */
const placeholderParts = (value: string) => value.split(PLACEHOLDER)

const variable = (name: string) =>
  name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(?=\d|$)/, 'VALUE_')
    .replace(/_$/, '')

const shellWord = (value: string) =>
  /^[\w:/.%~-]+$/.test(value) ? value : quoted(value)

const quoted = (value: string) => `'${value.replaceAll("'", "'\\''")}'`
