import { PFError } from '@ts-pf/protocol'
import type { CallInterceptor } from '@ts-pf/server'
import type { Credential } from './credential.js'
import { scopeOf } from './meta.js'

/**
 * The one place a token's scopes are checked, for both doors. A procedure that
 * declares no scope is refused to everyone.
 */
export function enforceScope(missingScope: string): CallInterceptor {
  return async ({ context, meta, path, next }) => {
    const scope = scopeOf(meta)
    if (scope === undefined) {
      throw new Error(`"${path.join('.')}" declares no scope`)
    }
    const { credential } = context as { credential: Credential }
    if (!credential.scopes.includes(scope)) {
      throw new PFError({
        code: missingScope,
        status: 403,
        message: `This needs the ${scope} permission`,
        data: { scope },
      })
    }
    return next()
  }
}
