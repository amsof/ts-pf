/**
 * What an active access token stands for. Add what your handlers need, such
 * as the person: they get the whole value as `context.credential`.
 */
export type Credential = {
  /** What the person allowed. */
  readonly scopes: readonly string[]
  readonly clientId?: string
  /** A token past it is refused, whatever the verifier said. */
  readonly expiresAt?: Date
}

/**
 * The credential behind a token, or `null` for one that is not active or was
 * given out for another address: its resource (audience) must be `<url>/mcp`,
 * whichever door it is used at. A throw answers 500, never 401: an app that
 * hears 401 throws its token away.
 */
export type VerifyToken<C extends Credential> = (
  token: string,
) => C | null | Promise<C | null>

/** The credential a request carries, or `null` without an active one. */
export async function bearerCredential<C extends Credential>(
  request: Request,
  verifyToken: VerifyToken<C>,
): Promise<{ token: string; credential: C } | null> {
  const header = request.headers.get('authorization') ?? ''
  const token = /^Bearer +(\S+)$/i.exec(header)?.[1]
  if (token === undefined) return null
  const credential = await verifyToken(token)
  if (!credential) return null
  const { expiresAt } = credential
  // Written so that an invalid date is refused too.
  if (expiresAt !== undefined && !(expiresAt.getTime() > Date.now())) {
    return null
  }
  return { token, credential }
}
