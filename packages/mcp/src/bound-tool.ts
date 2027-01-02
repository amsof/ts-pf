import type { JsonSchema } from '@ts-pf/docs'
import { defined } from '@ts-pf/protocol'
import {
  modelInputSchema,
  modelOutputSchema,
  requiresKey,
  type SchemaIssue,
} from './schema.js'
import type { ToolSpec } from './tool.js'
import {
  annotationsFor,
  contractMeta,
  descriptionOf,
  effectOf,
  retryKeyOf,
  titleOf,
} from './tool-meta.js'
import type { McpToolDefinition, McpToolInfo } from './types.js'

/** One tool after binding: computed once, so listing and calling only read it. */
export type BoundTool = {
  readonly name: string
  readonly spec: ToolSpec
  /** `McpCallInfo.tool` for this tool's `.visible()` and calls. */
  readonly info: McpToolInfo
  /** The schema the model fills (injected keys removed). */
  readonly inputSchema: JsonSchema
  /** `structuredContent` is returned only when `outputSchema` is advertised. */
  readonly structured: boolean
  readonly definition: McpToolDefinition
  /** Schema and retry-key problems for `audit()`. */
  readonly issues: readonly SchemaIssue[]
}

function withExamples(description: string, examples: readonly unknown[]) {
  if (examples.length === 0) return description
  const lines = examples.map((example) => JSON.stringify(example)).join('\n')
  return `${description}\n\nExamples:\n${lines}`
}

function unaskedFor(retryKey: string): SchemaIssue {
  return {
    level: 'error',
    message: `retry key "${retryKey}" is not a required input of the tool, so a repeated call may run twice. Leave it to the model: no .inject(), and keep it under this name in an .input() schema`,
  }
}

export function bindTool(name: string, spec: ToolSpec): BoundTool {
  const input = modelInputSchema(spec)
  const output = modelOutputSchema(spec)
  const effect = effectOf(spec)
  const retryKey = effect === 'read' ? undefined : retryKeyOf(spec)
  const repeatable =
    retryKey !== undefined && requiresKey(input.schema, retryKey)
  const definition: McpToolDefinition = {
    name,
    ...defined({ title: titleOf(spec) }),
    description: withExamples(descriptionOf(spec), spec.examples),
    inputSchema: input.schema,
    annotations: annotationsFor(effect, repeatable),
    effect,
  }
  if (output.schema) definition.outputSchema = output.schema
  return {
    name,
    spec,
    info: Object.freeze({ name, path: spec.path, meta: contractMeta(spec) }),
    inputSchema: input.schema,
    structured: output.schema !== undefined,
    definition,
    issues: [
      ...input.issues,
      ...output.issues,
      ...(retryKey !== undefined && !repeatable ? [unaskedFor(retryKey)] : []),
    ],
  }
}
