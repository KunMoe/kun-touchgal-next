import type { GameResourceCore } from '~/types/api/game'
import type {
  CreatorApplicationStatus,
  FeedbackStatus
} from '~/constants/ticket'
import type { PurgedUserReference } from '~/server/account/userReferences'
import type { ModerationHealth } from '~/server/moderation/health'
import type { KunIsoDate } from '~/types/date'

export type AdminStatsName =
  'user' | 'active' | 'game' | 'game_resource' | 'game_comment'

export interface SumData {
  userCount: number
  galgameCount: number
  galgameResourceCount: number
  galgamePatchResourceCount: number
  galgameCommentCount: number
}

export interface OverviewData {
  newUser: number
  newActiveUser: number
  newGalgame: number
  newGalgameResource: number
  newComment: number
}

export interface AdminUser {
  id: number
  name: string
  email: string
  enable2FA: boolean
  bio: string
  avatar: string
  role: number
  status: number
  dailyImageCount: number
  moemoepoint: number
  created: KunIsoDate
  _count: {
    game: number
    game_resource: number
  }
}

// PUT /api/admin/user 的应答: 写后的可编辑列 (服务端的真值, 不是这次提交的值)
export type AdminUserPatchResult = Pick<
  AdminUser,
  | 'id'
  | 'name'
  | 'email'
  | 'bio'
  | 'role'
  | 'status'
  | 'dailyImageCount'
  | 'moemoepoint'
>

export interface AdminCreator {
  id: number
  status: CreatorApplicationStatus
  user: KunUser
  resourceCount: number
  created: KunIsoDate
}

export interface AdminGalgame {
  id: number
  uniqueId: string
  name: string
  banner: string
  user: KunUser
  created: KunIsoDate
}

// 后台资源列表 (app/api/game/resource/_dto.ts 的 toAdminResource): 不带点赞与上传者资源数
export interface AdminResource extends GameResourceCore {
  gameName: string
}

// 后台评论列表 (app/api/admin/comment/get.ts)
export interface AdminComment {
  id: number
  uniqueId: string
  user: KunUser
  // 摘要 (adminCommentExcerpt): 落库 HTML 可信时是显示文本, 否则是折叠空白后的原文
  content: string
  gameName: string
  gameId: number
  // 资源评论所属的资源, 作品评论为 null。链接要看 status: 资源隐藏时它的评论区前台打不开
  resource: { id: number; status: number } | null
  like: number
  created: KunIsoDate
  // 0 - 正常, 1 - 待审核, 2 - 隐藏 (/admin only)
  status: number
}

export interface AdminRating {
  id: number
  uniqueId: string
  user: KunUser
  recommend: string
  overall: number
  playStatus: string
  shortSummary: string
  spoilerLevel: string
  gameName: string
  gameId: number
  like: number
  // 0 - 正常, 1 - 待审核, 2 - 隐藏 (/admin only)
  status: number
  created: KunIsoDate
}

export interface AdminFeedback {
  id: number
  content: string
  status: FeedbackStatus
  // 处理时给用户的回复, 没写为空串
  reply: string
  user: KunUser
  // 游戏已删除 (或搬迁之前就反查不到) 时为 null
  game: { uniqueId: string; name: string } | null
  created: KunIsoDate
}

export type AdminReportTargetType = 'comment' | 'rating'

export interface AdminReportGameSummary {
  id: number
  uniqueId: string
  name: string
}

export interface AdminReportCommentSummary {
  id: number
  contentPreview: string
  // 资源评论的资源 id (深链到资源详情页); 游戏评论为 null
  resourceId: number | null
}

export interface AdminReportRatingSummary {
  id: number
  shortSummary: string
  overall: number
  recommend: string
  playStatus: string
}

export interface AdminReport {
  id: number
  targetType: AdminReportTargetType
  status: number
  reason: string
  handlerReply: string
  handledAt: KunIsoDate | null
  created: KunIsoDate
  sender: KunUser
  reportedUser: KunUser | null
  handler: KunUser | null
  game: AdminReportGameSummary
  comment: AdminReportCommentSummary | null
  rating: AdminReportRatingSummary | null
}

export interface AdminLog {
  id: number
  type: string
  // 写日志的管理员账号已删除时为 null
  user: KunUser | null
  // 写入那一刻操作者的名字: 账号删除后靠它认人。迁移 0022 之前写入、回填时账号已删除的行,
  // 以及此后 cron 写的行 (群发任务收尾) 没有
  actorName: string | null
  content: string
  created: KunIsoDate
}

// 一次群发邮件任务的进度 (server/mail/campaign.ts)。total 是创建时估计的收件人数,
// 发送期间有人退订或重新开启通知, 最终的 sent + failed 可以与它不等
export interface AdminMailCampaign {
  id: number
  templateId: string
  title: string
  // sending | paused | done | cancelled
  status: string
  // 发起这个任务的站点地址; runsHere 为 false 的任务是随数据库副本带过来的, 本站不会推进它
  siteOrigin: string
  runsHere: boolean
  total: number
  sent: number
  failed: number
  // 自动暂停的原因, 没有暂停过或已继续发送时为空串
  lastError: string
  // 发起的管理员账号已删除时为 null
  creator: KunUser | null
  created: KunIsoDate
  finished: KunIsoDate | null
}

// 删号一次请求的结果 (server/account/deleteAccount.ts)。内容多的账号要分几次请求才能清完:
// done 为 false 时账号已封禁、内容删了一部分, remaining 是各类还剩的行数, 再请求一次即可续上
export type AdminUserDeletionRemaining = Partial<
  Record<PurgedUserReference, number>
>

export type AdminUserDeletionResult =
  { done: true } | { done: false; remaining: AdminUserDeletionRemaining }

// 删号会连带删掉的别人的内容各有多少 (server/account/purgeCounts.ts), 只在删除之前的确认里出现
export interface AdminUserDeletionCollateral {
  resource: number
  comment: number
  rating: number
  favorite: number
}

export interface AdminRedirectConfig {
  enableRedirect: boolean
  excludedDomains: string[]
  delaySeconds: number
}

// DLsite 推广设置, 空串即未配置: couponLink 是「领取优惠券」的落地页, affiliateId 拼进条目的 DLsite 购买链接
export interface AdminDlsiteConfig {
  couponLink: string
  affiliateId: string
}

export interface AdminModerationTask {
  id: number
  contentType: string
  contentId: number | null
  status: string
  rejectCode: string
  rejectReason: string
  payload: {
    text?: string
    name?: string
    bio?: string
    pendingLink?: string
    archiveLink?: string
  }
  verdict: unknown
  model: string
  tokensIn: number
  tokensOut: number
  retry: number
  // 依赖类失败 (供应商不可用、限流、配置错误) 的推迟次数, 与 retry 分开记账
  deferCount: number
  // 最近一次失败的类别 (MODERATION_FAILURE_KIND); 空串 = 没有失败过或裁决已落定
  failureKind: string
  dryRun: boolean
  user: KunUser
  // 资源评论任务的资源 id (深链到资源详情页); 其余任务为 null
  commentResourceId?: number | null
  // 评论 / 评价 / 资源所属的游戏; 头像 / 签名任务或内容已删除时为 null
  game: {
    uniqueId: string
    name: string
  } | null
  created: KunIsoDate
  reviewed: KunIsoDate | null
}

export interface AdminModerationBlacklistItem {
  id: number
  pattern: string
  // 生效的文本类型; 空数组 = 全部生效
  contentTypes: string[]
  // 添加规则的管理员账号已删除时为 null
  user: KunUser | null
  created: KunIsoDate
}

export interface AdminModerationStats {
  todayTotal: number
  statusCounts: Record<string, number>
  tokensIn: number
  tokensOut: number
  // 审核 worker 上报的车道状态; null = 超过两分钟没有上报 (cron 进程可能没在运行)
  worker: ModerationHealth | null
  // 最早一条仍在待审核的任务的创建时间; 队列为空时为 null
  oldestPendingAt: KunIsoDate | null
  // 转人工的任务按失败类别 (MODERATION_FAILURE_KIND) 计数
  manualKindCounts: Record<string, number>
  // 没有失败类别的转人工任务: AI 拿不准的 (有裁决), 与引入失败类别之前转人工的
  manualUnsureCount: number
  manualUnclassifiedCount: number
}
