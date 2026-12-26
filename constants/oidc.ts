// 依赖方应用可以登记的 scope 与授权类型, 后台表单与 validations/oidc.ts 共用。只列 provider 支持的
// (scope 由 config/oidc.ts 的 OIDC_CLAIMS 加上游自带的 offline_access 决定): 多出一个, 上游在载入
// 这个客户端时就报错, 它的登录全部中断 (lib/oidc/__tests__/client.provider.test.ts 核对)
export const OIDC_CLIENT_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access'
] as const
export type OidcClientScope = (typeof OIDC_CLIENT_SCOPES)[number]

export const OIDC_CLIENT_GRANT_TYPES = [
  'authorization_code',
  'refresh_token'
] as const
