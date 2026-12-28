import { kunConfiguredSiteOrigins } from '~/config/env.public'
import type { NextRequest } from 'next/server'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// 这些端点以邮件里带出去的令牌为凭证, 不读会话 cookie, 因此本身已具备防伪造能力;
// 来的请求也附加不了 X-Requested-With 头:
// - 撤销邮箱变更: 确认页里的原生 form 提交, 令牌是一次性的
// - 一键退订: 邮箱服务商的服务器代收件人发来 (RFC 8058), 令牌是对 uid 的签名, 只能关掉
//   这个人的邮件通知
const CSRF_EXEMPT_PATHS = new Set([
  '/api/user/setting/email/revert',
  '/api/auth/email-notice/one-click'
])

export const KUN_CSRF_HEADER = 'x-requested-with'
export const KUN_CSRF_HEADER_VALUE = 'kun-fetch'

const parseHost = (value: string): string | null => {
  try {
    return new URL(value).host
  } catch {
    return null
  }
}

const getAllowedHosts = (): Set<string> => {
  const hosts = new Set<string>()
  for (const candidate of kunConfiguredSiteOrigins()) {
    const host = parseHost(candidate)
    if (host) hosts.add(host)
  }
  return hosts
}

const ALLOWED_HOSTS = getAllowedHosts()

export const verifyKunCsrf = (req: NextRequest): string | null => {
  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return null
  }

  if (CSRF_EXEMPT_PATHS.has(req.nextUrl.pathname)) {
    return null
  }

  if (req.headers.get(KUN_CSRF_HEADER) !== KUN_CSRF_HEADER_VALUE) {
    return '非法请求来源'
  }

  if (ALLOWED_HOSTS.size === 0) {
    return '服务端未配置允许的请求来源'
  }

  const origin = req.headers.get('origin')
  if (origin) {
    const host = parseHost(origin)
    return host && ALLOWED_HOSTS.has(host) ? null : '非法请求来源'
  }

  const referer = req.headers.get('referer')
  if (referer) {
    const host = parseHost(referer)
    return host && ALLOWED_HOSTS.has(host) ? null : '非法请求来源'
  }

  return '非法请求来源'
}
