import * as z from 'zod'
import { OIDC_CLIENT_GRANT_TYPES, OIDC_CLIENT_SCOPES } from '~/constants/oidc'
import { kunWebUrlSchema } from './env-url'
import { kunId } from './primitives'

const authMethods = [
  'client_secret_basic',
  'client_secret_post',
  'none'
] as const

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

const isAllowedCallback = (value: string) => {
  if (!kunWebUrlSchema.safeParse(value).success) {
    return false
  }
  const { protocol, hostname } = new URL(value)
  return protocol === 'https:' || LOOPBACK_HOSTS.has(hostname)
}

// 授权码与登出跳转都落在这些地址上。明文 http 只放行本机回环 (RFC 9700 2.1); 带 # 的地址与
// 自定义协议上游不收, 而它到载入客户端时才报错: 后台显示保存成功, 这个客户端的登录却全部中断。
// 文案带上原值: 表单里一行一个地址, 要看得出是哪一行
const callbackUri = z
  .string()
  .trim()
  .refine(isAllowedCallback, {
    error: ({ input }) =>
      `回调地址须为 https:// 开头的完整网址 (本机回环地址可以用 http): ${input}`
  })
  .refine((value) => !value.includes('#'), {
    error: ({ input }) => `回调地址不能带 # 片段: ${input}`
  })

export const oidcClientCreateSchema = z.object({
  client_name: z.string().trim().min(1).max(255),
  redirect_uris: z.array(callbackUri).min(1),
  post_logout_redirect_uris: z.array(callbackUri).default([]),
  scopes: z.array(z.enum(OIDC_CLIENT_SCOPES)).min(1),
  grant_types: z
    .array(z.enum(OIDC_CLIENT_GRANT_TYPES))
    .min(1)
    .default(['authorization_code', 'refresh_token']),
  token_endpoint_auth_method: z
    .enum(authMethods)
    .default('client_secret_basic'),
  is_first_party: z.boolean().default(false)
})

export const oidcClientUpdateSchema = oidcClientCreateSchema.extend({
  id: kunId('OIDC 客户端 ID'),
  disabled: z.boolean().default(false)
})

export const oidcClientDeleteSchema = z.object({
  id: kunId('OIDC 客户端 ID')
})

export const oidcClientResetSecretSchema = z.object({
  id: kunId('OIDC 客户端 ID')
})
