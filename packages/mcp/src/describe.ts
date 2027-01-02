import { type BoundTool, bindTool } from './bound-tool.js'
import { bucketDefinitions, hostBuckets } from './host.js'
import { dispatchToolName } from './names.js'
import type { ToolSpec } from './tool.js'
import { isHidden } from './tool-meta.js'
import { type AnyToolset, toolsetSpec } from './toolset.js'
import type { McpToolReference } from './types.js'

/**
 * A toolset's tools as a client sees them, without a caller or an app: for
 * documentation. Left out is what not everybody may see: a tool or a host
 * with a `.visible()` of its own, and a tool for a `hidden` procedure.
 */
export function describeTools(toolset: AnyToolset): McpToolReference[] {
  const { tools, hosts } = toolsetSpec(toolset)
  const flat = publicTools(tools).map((tool) => reference(tool))
  const hosted = Object.entries(hosts)
    .filter(([, host]) => !host.visible)
    .flatMap(([key, host]) => hostBuckets(key, host, publicTools(host.tools)))
    .flatMap((bucket) => [
      ...bucketDefinitions(bucket, bucket.inner).map((definition) => ({
        ...definition,
        path: '',
      })),
      ...bucket.inner.map(({ tool }) =>
        reference(tool, dispatchToolName(bucket.scope)),
      ),
    ])
  return [...flat, ...hosted]
}

function publicTools(tools: Readonly<Record<string, ToolSpec>>): BoundTool[] {
  return Object.entries(tools)
    .filter(([, spec]) => !spec.visible && !isHidden(spec))
    .map(([name, spec]) => bindTool(name, spec))
}

function reference(tool: BoundTool, through?: string): McpToolReference {
  return {
    ...tool.definition,
    path: tool.spec.path,
    ...(through !== undefined && { through }),
  }
}
