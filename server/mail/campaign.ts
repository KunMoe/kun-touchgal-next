import { and } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { lockAdvisory } from '~/server/db/locks'
import { kunCount } from '~/server/db/rows'
import { recordAdminAudit, recordSystemAudit } from '~/server/audit/adminAudit'
import { sendKunEmail } from '~/server/mail/sendKunEmail'
import {
  isCampaignTemplateId,
  kunUnsubscribePageUrl,
  renderCampaignEmail
} from '~/constants/email/campaign'
import {
  MAIL_CAMPAIGN_BATCH_SIZE,
  MAIL_CAMPAIGN_MIN_BATCH_INTERVAL_MS,
  MAIL_CAMPAIGN_PAUSE_FAILURE_RATIO
} from '~/constants/admin'
import { sliceCodePoints } from '~/utils/text/unicode'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import {
  createUnsubscribeHeaders,
  createUnsubscribeUrl
} from './unsubscribeToken'
import type { CampaignTemplateId } from '~/constants/email/campaign'
import type { KunActor } from '~/constants/role'
import type { AdminMailCampaign } from '~/types/api/admin'

// 群发邮件是一个持久化的任务 (mail_campaign 的一行), 不是一次请求: 路由只建任务, 定时任务
// 进程 (server/tasks/mailCampaignTask.ts) 每分钟调一次 runCampaignStep, 沿 user 主键按游标
// 一批一批地发。进度只存在任务行里, 所以进程被杀、部署、超时都只是「下一拍接着发」。
//
// 投递语义是至少一次: 先发出一批, 再推进游标。进程死在两者之间时这一批会重发, 重复的上界
// 是一批 (MAIL_CAMPAIGN_BATCH_SIZE 封); 反过来先推进再发的话, 同样的崩溃会让这一批人
// 永远收不到。
//
// 推进游标的那条条件更新 (WHERE id、status = 'sending'、cursor_user_id = 发这一批之前的
// 游标) 同时是三件事: 进度落库、取消检测 (任务被取消后它命中 0 行)、重叠防护 (万一有两个
// 进程在推进同一个任务, 落后的那个命中 0 行, 最多多发一批)。命中 0 行就停, 不再取下一批。
// 每一批发出之前还有一次同样守卫的认领 (只刷新 updated): 两批之间到来的取消在这里就被
// 看到, 不必等多发一批之后; 库此刻写不进去 (只读、磁盘满) 时它会抛错, 这一批就不发 ——
// 否则发得出去、记不下来, 每一拍都会把同一批人再发一遍。
// 这些守卫必须平铺在 UPDATE 自己的 WHERE 里, 由 __tests__/campaign.sql.test.ts 守着

// 还没有结束的任务: 发送中, 或因失败率过高自动暂停、等管理员决定继续还是取消
const ACTIVE_STATUSES = ['sending', 'paused']

// last_error 的列宽
const LAST_ERROR_LIMIT = 1007

// 任务行会随数据库的副本去到别的环境 (开发库就是生产库的副本)。每个任务记下发起它的站点
// 地址, 发信的进程只推进在自己这个地址上发起的: 否则带着一条 sending 任务的副本一旦被
// 开着定时任务的进程连上, 就会接着给真实用户发信
const currentSiteOrigin = () => new URL(kunUnsubscribePageUrl()).origin

export const createCampaign = async (
  input: { templateId: CampaignTemplateId; title: string; contentHtml: string },
  actor: KunActor
): Promise<{ campaignId: number } | string> => {
  // 收件范围在这里定格: 之后注册的用户不在这一次群发里。它与估计人数都在事务之外取:
  // 两者本来就是快照与估计, 而数人数要过滤整张 user 表, 不该压在通告锁与事务超时里
  const newest = await prisma.orm.public.user
    .select('id')
    .orderBy((user) => user.id.desc())
    .first()
  const maxUserId = newest?.id ?? 0
  const total = await kunCount(
    prisma.orm.public.user
      .where({ enable_email_notice: true })
      .where((user) => user.id.lte(maxUserId))
  )

  return kunTx('mail.campaign.create', async ({ tx, fail }) => {
    // 「没有进行中的任务才能新建」是查后插: 两个并发的创建各自都看不到对方还没提交的行,
    // 先在通告锁上排队, 后到的那个拿到锁时前一个已经提交。键固定为 0: 全站同一时刻至多
    // 一个进行中的群发
    await lockAdvisory(tx, 'mailCampaign', 0)

    const active = await tx.orm.public.mail_campaign
      .where((campaign) => campaign.status.in(ACTIVE_STATUSES))
      .select('id')
      .first()
    if (active) {
      fail(`群发任务 #${active.id} 还没有结束, 等它发完或取消之后才能再发起`)
    }

    const campaign = await tx.orm.public.mail_campaign.select('id').create({
      template_id: input.templateId,
      title: input.title,
      content_html: input.contentHtml,
      site_origin: currentSiteOrigin(),
      max_user_id: maxUserId,
      total,
      created_by: actor.uid
    })
    await recordAdminAudit(tx, actor, {
      action: 'mail_campaign.create',
      summary: `管理员 ${actor.name} 发起了群发邮件任务 #${campaign.id} (模板 ${input.templateId}, 预计 ${total} 封)\n标题: ${input.title}`
    })

    return { campaignId: campaign.id }
  })
}

export const transitionCampaign = async (
  campaignId: number,
  action: 'cancel' | 'resume',
  actor: KunActor
): Promise<{} | string> => {
  const failure = await kunTx(
    'mail.campaign.transition',
    async ({ tx, fail }) => {
      const moved =
        action === 'cancel'
          ? await tx.orm.public.mail_campaign
              .where({ id: campaignId })
              .where((campaign) => campaign.status.in(ACTIVE_STATUSES))
              .updateAndCount({ status: 'cancelled', finished: new Date() })
          : await tx.orm.public.mail_campaign
              .where({ id: campaignId, status: 'paused' })
              .updateAndCount({ status: 'sending', last_error: '' })
      if (moved === 0) {
        fail(
          action === 'cancel'
            ? '这个群发任务已经结束了'
            : '只有暂停中的群发任务可以继续发送'
        )
      }

      await recordAdminAudit(tx, actor, {
        action:
          action === 'cancel' ? 'mail_campaign.cancel' : 'mail_campaign.resume',
        summary: `管理员 ${actor.name} ${action === 'cancel' ? '取消了' : '继续发送'}群发邮件任务 #${campaignId}`
      })
    }
  )
  return failure ?? {}
}

export const listCampaigns = async (
  take: number
): Promise<AdminMailCampaign[]> => {
  const campaigns = await prisma.orm.public.mail_campaign
    .select(
      'id',
      'template_id',
      'title',
      'status',
      'site_origin',
      'total',
      'sent',
      'failed',
      'last_error',
      'created',
      'finished'
    )
    .include('creator', (user) => user.select('id', 'name', 'avatar'))
    .orderBy((campaign) => campaign.id.desc())
    .limit(take)
    .all()

  const here = currentSiteOrigin()
  return campaigns.map((campaign) => ({
    id: campaign.id,
    templateId: campaign.template_id,
    title: campaign.title,
    status: campaign.status,
    siteOrigin: campaign.site_origin,
    runsHere: campaign.site_origin === here,
    total: campaign.total,
    sent: campaign.sent,
    failed: campaign.failed,
    lastError: campaign.last_error,
    creator: campaign.creator,
    created: toKunIsoDate(campaign.created),
    finished: toKunIsoDateOrNull(campaign.finished)
  }))
}

interface CampaignMail {
  template_id: string
  title: string
  content_html: string
}

// 发给一个收件人; 任何失败都以异常表达, 由调用方按批统计
const sendToRecipient = async (
  campaign: CampaignMail,
  recipient: { id: number; email: string }
) => {
  // 任务创建之后模板被从代码里删掉了: 这一批全部失败, 任务随之自动暂停
  if (!isCampaignTemplateId(campaign.template_id)) {
    throw new Error(`邮件模板 ${campaign.template_id} 不存在`)
  }

  const { subject, html } = renderCampaignEmail(
    campaign.template_id,
    { titleHtml: campaign.title, contentHtml: campaign.content_html },
    createUnsubscribeUrl(recipient.id)
  )
  const error = await sendKunEmail({
    to: [recipient.email],
    subject,
    tag: campaign.template_id,
    html_body: html,
    plain_body: '请在支持 HTML 的邮件客户端中查看此邮件',
    headers: createUnsubscribeHeaders(recipient.id)
  })
  if (error) {
    throw new Error(error)
  }
}

// 游标已经越过收件范围: 把任务标成完成并记日志。任务此刻已不在 sending (被取消),
// 或游标被别的进程推进过, 则什么都不写
const finishCampaign = async (campaignId: number, cursor: number) => {
  const failure = await kunTx('mail.campaign.finish', async ({ tx, fail }) => {
    const count = await tx.orm.public.mail_campaign
      .where({ id: campaignId, status: 'sending', cursor_user_id: cursor })
      .updateAndCount({ status: 'done', finished: new Date() })
    if (count === 0) {
      fail('任务已不在发送中')
    }

    const finished = await tx.orm.public.mail_campaign
      .where({ id: campaignId })
      .select('sent', 'failed', 'created_by')
      .firstOrThrow()
    // 没有会话: 这一行由 cron 写, 挂在发起人名下
    await recordSystemAudit(tx, finished.created_by, {
      action: 'mail_campaign.finish',
      summary: `群发邮件任务 #${campaignId} 已发送完毕 (成功 ${finished.sent} 封, 失败 ${finished.failed} 封)`
    })
  })
  return failure === undefined
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const messageOf = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason)

// sent / failed 是这一拍里发出并已记进任务行的数量, 不是任务的累计值
export type CampaignStepResult =
  | { kind: 'idle' }
  // 时间预算用完, 任务还没发完, 下一拍接着推进
  | { kind: 'progress'; campaignId: number; sent: number; failed: number }
  | { kind: 'done'; campaignId: number; sent: number; failed: number }
  | {
      kind: 'paused'
      campaignId: number
      sent: number
      failed: number
      reason: string
    }
  // 任务已不在这个进程手里: 被取消了, 或游标被别的进程推进过
  | { kind: 'stopped'; campaignId: number; sent: number; failed: number }

// 推进最早的一个发送中的任务, 直到发完、自动暂停、被取消, 或 signal 中止 (调用方用它给
// 一拍定时间预算; 只在两批之间检查, 已经发出的那一批总会推进完游标)
export const runCampaignStep = async ({
  signal
}: {
  signal: AbortSignal
}): Promise<CampaignStepResult> => {
  const campaign = await prisma.orm.public.mail_campaign
    .where({ status: 'sending', site_origin: currentSiteOrigin() })
    .orderBy((campaign) => campaign.id.asc())
    .first()
  if (!campaign) {
    return { kind: 'idle' }
  }

  const campaignId = campaign.id
  let cursor = campaign.cursor_user_id
  let sent = 0
  let failed = 0

  while (!signal.aborted) {
    // 三条条件更新共用的守卫: 任务仍在发送中, 游标还是这个进程上次看到的那个
    const held = { id: campaignId, status: 'sending', cursor_user_id: cursor }

    // 走 user 主键, 不需要新索引。enable_email_notice 每批现查: 群发期间退订的人即时生效
    const recipients = await prisma.orm.public.user
      .where({ enable_email_notice: true })
      .where((user) =>
        and(user.id.gt(cursor), user.id.lte(campaign.max_user_id))
      )
      .select('id', 'email')
      .orderBy((user) => user.id.asc())
      .limit(MAIL_CAMPAIGN_BATCH_SIZE)
      .all()
    if (!recipients.length) {
      return (await finishCampaign(campaignId, cursor))
        ? { kind: 'done', campaignId, sent, failed }
        : { kind: 'stopped', campaignId, sent, failed }
    }

    // 发信之前先认领 (见文件头): 命中 0 行就停, 这一批不发
    const claimed = await prisma.orm.public.mail_campaign
      .where(held)
      .updateAndCount({ updated: new Date() })
    if (claimed === 0) {
      return { kind: 'stopped', campaignId, sent, failed }
    }

    const results = await Promise.allSettled(
      recipients.map((recipient) => sendToRecipient(campaign, recipient))
    )
    const rejected = results.filter((result) => result.status === 'rejected')
    const bad = rejected.length
    const ok = recipients.length - bad
    const nextCursor = recipients[recipients.length - 1].id

    // 这一批已经发出、却发现任务被取消了: 邮件已经送达, 记到已取消的任务行上, 数字才与
    // 实际发出的对得上。同样带游标守卫, 所以只记一次; 游标被别的进程推进过 (重叠) 则不记,
    // 那一批由对方记
    const stopAfterSend = async (): Promise<CampaignStepResult> => {
      const recorded = await prisma.orm.public.mail_campaign
        .where({ id: campaignId, status: 'cancelled', cursor_user_id: cursor })
        .updateAndCount((campaign, { fns }) => ({
          cursor_user_id: nextCursor,
          sent: fns.add(campaign.sent, ok),
          failed: fns.add(campaign.failed, bad)
        }))
      return recorded === 0
        ? { kind: 'stopped', campaignId, sent, failed }
        : {
            kind: 'stopped',
            campaignId,
            sent: sent + ok,
            failed: failed + bad
          }
    }

    // 失败的比例过高多半是中继出了问题: 停在这一批之前, 等管理员确认之后继续。不推进游标、
    // 不计数, 继续发送时这一批整批重发 —— 其中已经收到的人会再收到一封 (上界一批), 换来的
    // 是失败的人不被跳过。不足半批的 (只可能是最后一批) 不判: 那里一两个固定失败的地址就能
    // 占到一半, 判了的话任务永远发不完
    if (
      bad > 0 &&
      recipients.length * 2 >= MAIL_CAMPAIGN_BATCH_SIZE &&
      bad / recipients.length >= MAIL_CAMPAIGN_PAUSE_FAILURE_RATIO
    ) {
      const reason = sliceCodePoints(
        `一批 ${recipients.length} 封里有 ${bad} 封发送失败, 已自动暂停。其中一封的错误: ${messageOf(rejected[0].reason)}`,
        LAST_ERROR_LIMIT
      )
      const paused = await prisma.orm.public.mail_campaign
        .where(held)
        .updateAndCount({ status: 'paused', last_error: reason })
      return paused === 0
        ? stopAfterSend()
        : { kind: 'paused', campaignId, sent, failed, reason }
    }

    const advanced = await prisma.orm.public.mail_campaign
      .where(held)
      .updateAndCount((campaign, { fns }) => ({
        cursor_user_id: nextCursor,
        sent: fns.add(campaign.sent, ok),
        failed: fns.add(campaign.failed, bad)
      }))
    if (advanced === 0) {
      return stopAfterSend()
    }

    cursor = nextCursor
    sent += ok
    failed += bad

    await sleep(MAIL_CAMPAIGN_MIN_BATCH_INTERVAL_MS)
  }

  return { kind: 'progress', campaignId, sent, failed }
}
