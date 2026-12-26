import { ADMIN_LOG_CONTENT_LIMIT } from '~/constants/admin'
import type { AdminLogType } from '~/constants/admin'
import type { KunActor } from '~/constants/role'
import type { KunTx } from '~/prisma/index'

// 管理审计 (admin_log 表) 的唯一写入口 (T58)。别处不碰 admin_log 的写方法 (kun/inv-audit-01)。
// 「这次特权写入要不要留痕、记在谁名下、日志与业务写入是否同生共死、超长怎么办」原先由每个写入点
// 各自决定一次: 截断靠各处记得调 helper (#5 一次修了 4 处溢出), 操作者的名字只在正文的自由文本里
// (账号删除后就认不出是谁), 新入口要不要写日志全凭记得 (OIDC 客户端管理上线时三个写入口都没有)。
//
// 留什么: summary 只写 id、操作者与变更摘要。不序列化整行 (整行 user 曾把密码散列、TOTP 种子与
// 备份码带进日志, ef7c9f41 之前; 现存三处有界的整行文案是 #5 裁定逐字保留的存量), 凭据类的值
// (OIDC 的 client_secret、令牌、密码) 一律不进 summary。
//
// 与业务写入的关系 (db 传什么):
// - handler 自己开了事务: 传事务客户端, 日志与业务写入一起提交、一起回滚。
// - 效果发生在数据库之外 (Redis、对象存储), 或业务已由别的服务提交: 效果之后传顶层 prisma, 失败照常
//   抛出。这里无条件截到列宽以内, 日志不会因为内容太长而写不进去。
// - 不吞它的失败: 吞掉就等于这次特权操作没有留痕。lint 拦得住的是不直接 await 的调用 (.catch、
//   void、Promise.all 里)、放进 ctx.afterCommit / onRollback / after() 的 (执行器只记日志);
//   包一层 try / catch 或自己的 async 函数再吞, lint 看不见, 同样不许。唯一的例外是「重试会把
//   不可逆的外部效果再做一遍」的入口, 现在只有批量审核一处, 用带理由的 eslint-disable 登记。
// KunTx 不强制「同事务」: 顶层客户端在结构上也能赋给它, 传哪个由调用点负责。
//
// 入口的覆盖: 特权写入口在 kunRoute 的 audit 字段声明自己记在哪些动作名下 (或写明不留痕的理由),
// app/api/__tests__/routeManifest.test.ts 的「管理审计覆盖」拿声明与该入口导入闭包里的写入调用
// 两边对账 (声明了的要写得到, 写得到的要声明)

// 动作 → admin_log.type (后台日志页的类型标签)。动作名本身不落库: 它是调用点与入口声明之间的
// 对账键; 以后要按对象检索, 再给 entry 加必填的 target 字段并落成列
export const ADMIN_AUDIT_ACTIONS = {
  'appeal.approve': 'approve',
  'appeal.decline': 'decline',
  'comment.update': 'update',
  'comment.status': 'update',
  'comment.delete': 'delete',
  'rating.update': 'update',
  'rating.status': 'update',
  'rating.delete': 'delete',
  'resource.update': 'update',
  'resource.status': 'update',
  'resource.delete': 'delete',
  'resource.approve': 'approve',
  'resource.decline': 'decline',
  'creator.approve': 'approve',
  'creator.decline': 'decline',
  'moderation.review': 'update',
  'moderation.retry': 'update',
  'moderation.batch': 'update',
  'moderation_blacklist.create': 'create',
  'moderation_blacklist.delete': 'delete',
  'report.handle': 'update',
  'feedback.handle': 'update',
  'setting.moderation': 'update',
  'setting.register': 'update',
  'setting.redirect': 'update',
  'setting.dlsite': 'update',
  'oidc_client.create': 'create',
  'oidc_client.update': 'update',
  'oidc_client.reset_secret': 'update',
  'oidc_client.delete': 'delete',
  'shop_offer.create': 'create',
  'shop_offer.update': 'update',
  'shop_code.import': 'create',
  'shop_code.clear': 'delete',
  'game.delete': 'delete',
  'user.update': 'update',
  'user.2fa_disable': 'update',
  'user.delete_start': 'delete',
  'user.delete': 'delete',
  'mail_campaign.create': 'create',
  'mail_campaign.cancel': 'update',
  'mail_campaign.resume': 'update',
  'mail_campaign.finish': 'update'
} as const satisfies Record<string, AdminLogType>

export type AdminAuditAction = keyof typeof ADMIN_AUDIT_ACTIONS

export interface AdminAuditEntry {
  action: AdminAuditAction
  summary: string
}

type AdminAuditDb = Pick<KunTx, 'orm'>

const TRUNCATED_SUFFIX = '...(truncated)'

// 按码元截, 结果不超过列宽 (码元数不小于字符数)。截在代理对中间留下的孤立代理, 驱动把它
// 编码成 U+FFFD 写入, 不会被拒收 (那是 jsonb 才有的问题)
export const truncateAuditSummary = (summary: string) =>
  summary.length <= ADMIN_LOG_CONTENT_LIMIT
    ? summary
    : `${summary.slice(0, ADMIN_LOG_CONTENT_LIMIT - TRUNCATED_SUFFIX.length - 1)}${TRUNCATED_SUFFIX}`

const write = async (
  db: AdminAuditDb,
  actor: { uid: number | null; name: string | null },
  entry: AdminAuditEntry
) => {
  await db.orm.public.admin_log.create({
    type: ADMIN_AUDIT_ACTIONS[entry.action],
    user_id: actor.uid,
    actor_name: actor.name,
    content: truncateAuditSummary(entry.summary)
  })
}

// 操作者只收会话里的 KunActor (kunRoute 的 actor 原样下传): 名称快照取自它, 不为拼文案重查 user
export const recordAdminAudit = (
  db: AdminAuditDb,
  actor: KunActor,
  entry: AdminAuditEntry
): Promise<void> => write(db, { uid: actor.uid, name: actor.name }, entry)

// 没有会话的写者 (cron 给群发任务收尾) 用: 这一行不是谁的操作, 只挂在发起人名下 (发起人账号
// 已删除时 ownerUid 为 null), 不记名称快照
export const recordSystemAudit = (
  db: AdminAuditDb,
  ownerUid: number | null,
  entry: AdminAuditEntry
): Promise<void> => write(db, { uid: ownerUid, name: null }, entry)
