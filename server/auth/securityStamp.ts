import { kunLog } from '~/lib/log.server'
import type { KunLogFields } from '~/lib/log.server'

// 安全戳 (user.security_stamp) 的读法与比较。戳由 securityEvents.ts 与凭据写在同一条语句里;
// 站点令牌带签发时读到的戳 (cs, 毫秒), 解析时必须与库里的值相等; OIDC 令牌没法带自定义版本,
// 签发得比戳早 (秒) 就失效。库里的 null 与不带 cs 的存量令牌都按 0 处理, 上线不会把人踢下线

// 不一致就拒绝, 并记一行日志 (OIDC 一类在改密之后出现是预期的)。影子模式 ('shadow') 只记日志、
// 照常放行: 2026-12-20 看过生产日志、站点与 2FA 两类不一致为 0 之后切到强制。出现误登出时改回
// 'shadow' 单独发布就能退回, 库里的戳与已签发的令牌不受影响
export const KUN_SECURITY_STAMP_MODE = 'enforce' as 'shadow' | 'enforce'

export const stampValueOf = (stamp: Date | null | undefined) =>
  stamp ? stamp.getTime() : 0

export const tokenStampOf = (payload: { cs?: unknown }) =>
  typeof payload.cs === 'number' && Number.isFinite(payload.cs) ? payload.cs : 0

export type KunStampMismatchSource = 'site' | 'two-factor' | 'oidc'

// 记一行可 grep 的日志 (pm2 logs | grep auth.security_stamp_mismatch), 返回是否应当拒绝。
// quiet: 已知的良性竞态 (重签与同一会话的并发请求), 不记日志, 只按模式给结论
export const rejectOnStampMismatch = (
  source: KunStampMismatchSource,
  detail: Omit<KunLogFields<'auth.security_stamp_mismatch'>, 'mode' | 'source'>,
  { quiet = false }: { quiet?: boolean } = {}
) => {
  if (!quiet) {
    kunLog('auth.security_stamp_mismatch', {
      mode: KUN_SECURITY_STAMP_MODE,
      source,
      ...detail
    })
  }
  return KUN_SECURITY_STAMP_MODE === 'enforce'
}
