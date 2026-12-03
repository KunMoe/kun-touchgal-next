import { kunIsDev } from '~/config/env.public'

export const kunCookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: !kunIsDev(),
  maxAge: maxAgeSeconds
})
