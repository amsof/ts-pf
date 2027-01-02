import { type ValidationIssue, validateSchema } from '@ts-pf/contract'
import { type CatalogOptions, catalog } from '../catalog.js'
import { walkContract } from '../walk.js'
import { sampleOf } from './samples.js'

export type SampleFinding = {
  /** The procedure, such as `books.add`. */
  readonly path: string
  /** What its input schema says about the sample, as `title: Too short`. */
  readonly message: string
}

/**
 * Checks each request in the docs pages against the input schema it was made
 * from. A schema can have rules that JSON Schema can't carry, such as a
 * `.refine()` over two fields: `examples` on the fields make such a sample
 * fit. Run it in a test and expect `[]`.
 */
export async function auditSamples(
  contract: unknown,
  options: Pick<CatalogOptions, 'filter'> = {},
): Promise<SampleFinding[]> {
  const inputs = new Map(
    walkContract(contract).map(({ path, procedure }) => [
      path.join('/'),
      procedure['~pf'].input,
    ]),
  )
  const findings = await Promise.all(
    catalog(contract, options).procedures.map(async ({ key, path, input }) => {
      const sample = input && sampleOf(input)
      if (sample === undefined) return []
      const messages = await problemsOf(inputs.get(key), sample)
      return messages.map((message) => ({ path: path.join('.'), message }))
    }),
  )
  return findings.flat()
}

async function problemsOf(schema: unknown, sample: unknown): Promise<string[]> {
  try {
    const result = await validateSchema(schema, sample)
    return result.success ? [] : result.issues.map(messageOf)
  } catch (error) {
    // A rule of the schema threw. The other calls are still worth hearing of.
    return [error instanceof Error ? error.message : String(error)]
  }
}

function messageOf({ path, message }: ValidationIssue): string {
  return path.length > 0 ? `${path.join('.')}: ${message}` : message
}
