import { jwtVerify } from 'jose/jwt/verify'
import { kunServerEnv } from '~/config/env.server'
import type { KunGalgamePayload } from '~/server/auth/session'

export const verifyKunTokenEdge = async (token: string) => {
  if (!token) {
    return null
  }
  try {
    const { jwtSecret, jwtIss, jwtAud } = kunServerEnv.auth()
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(jwtSecret),
      {
        issuer: jwtIss,
        audience: jwtAud,
        algorithms: ['HS256']
      }
    )
    return payload as unknown as KunGalgamePayload
  } catch {
    return null
  }
}
