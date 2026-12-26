import { and } from '@prisma/orm-postgres/orm-client'
import { cookies } from 'next/headers'
import {
  deleteKunToken,
  deleteOtherKunTokenSessions,
  reissueKunSessionToken
} from './session'
import { invalidateUserSession } from './sessionCache'
import { scheduleSecurityNotice } from '~/server/mail/securityNotice'
import type { KunSecurityNoticeEvent } from '~/constants/email/security-notice'
import type { KunFilter, KunUpdate } from '~/prisma/builder'
import type { KunTx } from '~/prisma/index'
import type { KunGalgamePayload } from './session'

// 账号安全事件与它们的策略。「哪个事件吊销什么、要不要告诉本人」只写在 KUN_SECURITY_POLICY 这一张表里:
//   bumpStamp: 与凭据写在同一条语句里刷新安全戳。站点上别的会话与 OIDC 令牌因此在结构上失效,
//              不依赖提交之后的删键有没有跑完 (在途登录、2FA 第二步的窗口也拦得住)
//   current:   发起这次变更的会话: revoke 登出 (清 cookie), keep 保留 (刷新了戳就重签),
//              none 没有当前会话 (邮件链接、管理员代为操作、脚本)
//   redis:     提交之后删哪些会话键 (all 全部 / others 除当前之外 / none), 是卫生清理, 也让
//              会话列表立刻反映出来
//   notify:    发信告诉本人, 信里写着不是本人操作时怎么办。为 true 的事件要在
//              constants/email/security-notice.ts 有文案, 有文案的必须为 true (按类型对账)。
//              改邮箱为 false: 它的通知带撤销链接, 由路由在写库之前先发往旧邮箱, 发不出去就不改
// 用法: 写凭据经 applyKunCredentialChange (可以在事务里), 提交之后调 finishKunSecurityEvent
export type KunSecurityEvent =
  | 'password-changed'
  | 'password-reset'
  | 'password-rehashed'
  | 'email-changed'
  | 'email-reverted'
  | '2fa-secret-staged'
  | '2fa-secret-sealed'
  | '2fa-enabled'
  | '2fa-disabled'
  | '2fa-disabled-by-admin'
  | 'admin-edited'
  | 'admin-credentials-changed'
  | 'creator-approved'
  | 'username-reserved-migrated'
  | 'other-sessions-revoked'
  | 'account-deletion-started'
  | 'account-deleted'
  | 'ban-detected'

interface KunSecurityPolicy {
  bumpStamp: boolean
  current: 'revoke' | 'keep' | 'none'
  redis: 'all' | 'others' | 'none'
  notify: boolean
}

export const KUN_SECURITY_POLICY = {
  'password-changed': {
    bumpStamp: true,
    current: 'revoke',
    redis: 'all',
    notify: true
  },
  'password-reset': {
    bumpStamp: true,
    current: 'none',
    redis: 'all',
    notify: true
  },
  // 登录时把旧格式的哈希换成新格式: 密码没变, 不动任何会话
  'password-rehashed': {
    bumpStamp: false,
    current: 'none',
    redis: 'none',
    notify: false
  },
  // 改邮箱、启用 / 关闭 2FA: 其它设备全部登出, 发起变更的这台保留 (重签)
  'email-changed': {
    bumpStamp: true,
    current: 'keep',
    redis: 'others',
    notify: false
  },
  // 撤销邮箱变更 (邮件链接, 没有当前会话): 改走邮箱的人手里多半还握着一个会话, 全部登出,
  // 刷新戳让已签发给依赖方的 OIDC 令牌一并作废
  'email-reverted': {
    bumpStamp: true,
    current: 'none',
    redis: 'all',
    notify: false
  },
  // 只生成待确认的密钥: 2FA 还没生效, 不动会话
  '2fa-secret-staged': {
    bumpStamp: false,
    current: 'none',
    redis: 'none',
    notify: false
  },
  // 存量明文 TOTP 种子改存密文 (scripts/encryptTotpSecrets.ts): 种子没变, 不动任何会话。
  // 会话缓存里没有种子, 写完不必 finishKunSecurityEvent
  '2fa-secret-sealed': {
    bumpStamp: false,
    current: 'none',
    redis: 'none',
    notify: false
  },
  '2fa-enabled': {
    bumpStamp: true,
    current: 'keep',
    redis: 'others',
    notify: true
  },
  '2fa-disabled': {
    bumpStamp: true,
    current: 'keep',
    redis: 'others',
    notify: true
  },
  '2fa-disabled-by-admin': {
    bumpStamp: false,
    current: 'none',
    redis: 'all',
    notify: true
  },
  // 改权 (降权 / 封禁) 必须删光会话: 鉴权缓存只在命中 Redis 会话之后才读, 删掉会话是「旧权限
  // 缓存不被采信」的根闸门 (只轮转缓存版本键会被吞掉失败)
  'admin-edited': {
    bumpStamp: false,
    current: 'none',
    redis: 'all',
    notify: false
  },
  // 后台替人改了密码或邮箱 (账号恢复): 与本人改密一样刷新戳, 已签发给依赖方的 OIDC 令牌一并作废
  'admin-credentials-changed': {
    bumpStamp: true,
    current: 'none',
    redis: 'all',
    notify: true
  },
  // 只把普通用户提为创作者: 升权, 鉴权缓存失效即可, 不登出
  'creator-approved': {
    bumpStamp: false,
    current: 'none',
    redis: 'none',
    notify: false
  },
  'username-reserved-migrated': {
    bumpStamp: false,
    current: 'none',
    redis: 'all',
    notify: false
  },
  // 「退出其它设备」: 刷新戳让被退出的设备手里的 OIDC 令牌也作废
  'other-sessions-revoked': {
    bumpStamp: true,
    current: 'keep',
    redis: 'others',
    notify: false
  },
  // 删号的第一步是封禁 (server/account/deleteAccount.ts): 与后台封禁一样删光会话, 之后分批清除
  // 内容的期间, 该账号的请求都被 status 闸门拒绝
  'account-deletion-started': {
    bumpStamp: false,
    current: 'none',
    redis: 'all',
    notify: false
  },
  'account-deleted': {
    bumpStamp: false,
    current: 'none',
    redis: 'all',
    notify: false
  },
  // 解析会话时发现账号已不存在或已封禁 (库给出的正面证据)
  'ban-detected': {
    bumpStamp: false,
    current: 'none',
    redis: 'all',
    notify: false
  }
} as const satisfies {
  [Event in KunSecurityEvent]: KunSecurityPolicy & {
    notify: Event extends KunSecurityNoticeEvent ? true : false
  }
}

const isNoticeEvent = (
  event: KunSecurityEvent
): event is KunSecurityNoticeEvent => KUN_SECURITY_POLICY[event].notify

type KunUserWriter = Pick<KunTx, 'orm'>

// 写凭据或安全属性的唯一入口 (server/auth 之外对这几列的写入由 lint 的 kun/inv-auth-04 拦住)。
// 平铺 WHERE 的 updateAndCount: 调用方的前置条件 (旧邮箱、旧哈希、2FA 状态) 放在 where 里,
// 并发下由数据库重新判定, 命中 0 行就是没写成。策略要求时安全戳写在同一个 data 里。
// 保留并重签当前会话的事件 (current: keep 且刷新戳) 还要以当前令牌带的戳为条件 (currentStamp,
// 即 tokenStampOf(payload)): 这个请求通过鉴权之后戳若已被别处刷新 (重置密码、另一台设备
// 退出其它设备), 它的会话本该失效, 命中 0 行, 不能接着删别人的会话再把自己重签回来
export const applyKunCredentialChange = async (
  db: KunUserWriter,
  {
    uid,
    event,
    data,
    where,
    currentStamp
  }: {
    uid: number
    event: KunSecurityEvent
    // 萌萌点只由 server/points 写 (kun/inv-points-01): 写入体里带着它 (含经展开带进来的) 编译不过
    data: KunUpdate<'user'> & { moemoepoint?: never }
    where?: KunFilter<'user'>
    currentStamp?: number
  }
): Promise<{ count: number; stamp: Date | null }> => {
  const policy: KunSecurityPolicy = KUN_SECURITY_POLICY[event]
  const keepsCurrent = policy.current === 'keep' && policy.bumpStamp
  if (keepsCurrent && currentStamp === undefined) {
    throw new Error(`安全事件 ${event} 需要传入当前令牌的安全戳`)
  }
  const stamp = policy.bumpStamp ? new Date() : null
  const count = await db.orm.public.user
    .where({ id: uid })
    .where((user) => (where ? where(user) : and()))
    .where(
      keepsCurrent
        ? { security_stamp: currentStamp ? new Date(currentStamp) : null }
        : {}
    )
    .updateAndCount(stamp ? { ...data, security_stamp: stamp } : data)
  return { count, stamp: count ? stamp : null }
}

const KUN_AUTH_TOKEN_COOKIE = 'kun-touchgal-token'

// 提交之后的收尾: 处理当前会话, 失效会话缓存, 按策略删会话键、发信告诉本人。current 是发起这次变更的会话
// (路由里 verifyHeaderCookie 拿到的 payload), stamp 是 applyKunCredentialChange 刚写下的戳。
// noticeEmail 是通知的收件地址, 不传就取账号当前的邮箱: 这次变更改了邮箱的要传变更之前的那个。
// currentLost: 策略要保留当前会话, 但重签时它已经不在了 (别处吊销了它), cookie 已清掉
export const finishKunSecurityEvent = async (
  uid: number,
  event: KunSecurityEvent,
  options: {
    current?: KunGalgamePayload
    stamp?: Date | null
    noticeEmail?: string
  } = {}
): Promise<{ revokedOthers: number; currentLost: boolean }> => {
  const policy: KunSecurityPolicy = KUN_SECURITY_POLICY[event]
  const { current, stamp, noticeEmail } = options
  if ((policy.redis === 'others' || policy.current !== 'none') && !current) {
    throw new Error(`安全事件 ${event} 需要传入当前会话`)
  }

  // 排在吊销之前: 变更已经提交, 吊销抛错 (Redis 故障) 时这封信也要发出去
  if (isNoticeEvent(event)) {
    scheduleSecurityNotice(uid, event, noticeEmail)
  }

  let revokedOthers = 0
  let currentLost = false
  try {
    // 戳已经变了, 当前会话手里的令牌带的是旧戳: 重签一张带新戳的 (同一个会话、同一个认证时刻)。
    // 必须排在失效鉴权缓存之前: 缓存里还是旧戳时, 同一浏览器的并发请求照常放行; 缓存一失效它就
    // 读到新戳, 而存储里若仍是旧令牌, resolveKunSiteSession 会把这个该保留的会话删掉。
    // 新令牌随这次响应才到浏览器, 那时缓存已经失效, 不会拿新戳去比缓存里的旧戳
    if (policy.current === 'keep' && policy.bumpStamp && current) {
      if (!stamp) {
        throw new Error(`安全事件 ${event} 刷新了安全戳, 重签需要传入新戳`)
      }
      currentLost = !(await reissueKunSessionToken(current, stamp))
    }
  } finally {
    // 重签抛错 (Redis 故障) 也要做完吊销: 缓存不失效, 别的会话还能凭里面的旧戳用到它过期
    await invalidateUserSession(uid)
    if (policy.redis === 'all') {
      await deleteKunToken(uid)
    } else if (policy.redis === 'others' && current) {
      revokedOthers = await deleteOtherKunTokenSessions(uid, current.jti)
    }
  }

  if (policy.current === 'revoke') {
    const cookie = await cookies()
    cookie.delete(KUN_AUTH_TOKEN_COOKIE)
  }

  return { revokedOthers, currentLost }
}
