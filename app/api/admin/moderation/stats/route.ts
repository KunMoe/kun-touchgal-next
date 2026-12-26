import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunSql } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunCount } from '~/server/db/rows'
import { readModerationHealth } from '~/server/moderation/health'
import { getKunSiteDayStart } from '~/utils/time'
import { toKunIsoDateOrNull } from '~/utils/isoDate'
import type { AdminModerationStats } from '~/types/api/admin'

export const GET = kunRoute.get({
  auth: 'user',
  capability: 'admin.access',
  handler: async () => {
    // 「今日」按站点日算 (utils/time.ts), 不按进程所在的时区
    const todayStart = getKunSiteDayStart()
    // 状态分布与 token 聚合限定近 30 天, 避免随任务表增长全表扫描
    const windowStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const [
      todayTotal,
      statusGroups,
      tokenAgg,
      [oldestPending],
      manualKindGroups,
      manualUnsure,
      worker
    ] = await Promise.all([
      kunCount(
        prisma.orm.public.moderation_task.where((task) =>
          task.created.gte(todayStart)
        )
      ),
      prisma.orm.public.moderation_task
        .where((task) => task.created.gte(windowStart))
        .groupBy('status')
        .aggregate((aggregate) => ({ total: aggregate.count() })),
      prisma.orm.public.moderation_task
        .where((task) => task.created.gte(windowStart))
        .aggregate((aggregate) => ({
          tokensIn: aggregate.sum('tokens_in'),
          tokensOut: aggregate.sum('tokens_out')
        })),
      // 下面几项看的是仍然挂着的任务, 不限 30 天: 待审核与转人工的行很少, 走
      // [status, next_attempt] 索引。车道被暂停时任务不转人工而是留在待审核, 所以
      // 「最早一条等了多久」是队列有没有在动的直接信号。
      // 这一条的 status 写成字面量, 不要换回 ORM 或绑定参数: 语句按文本命名 (prisma/pgClient.ts),
      // 同一条连接上执行 5 次之后库会改用不看参数值的通用计划, 按「各状态行数均等」估算,
      // 沿 created 索引把整张表扫完 (本地 11.6 万行: 0.1ms → 40ms)
      prisma.query(
        kunSql`
          SELECT min(created) AS created
          FROM moderation_task
          WHERE status = 'pending'`
          .returnsRow({
            created: { codecId: 'pg/timestamp-date@1', nullable: true }
          })
          .build()
      ),
      prisma.orm.public.moderation_task
        .where({ status: 'manual' })
        .groupBy('failure_kind')
        .aggregate((aggregate) => ({ total: aggregate.count() })),
      // 没有失败类别的转人工任务分两种: 有裁决的是 AI 拿不准 (m=1); 没有裁决的是
      // 引入失败类别之前转人工的, 原因只在 reject_reason 里
      kunCount(
        prisma.orm.public.moderation_task
          .where({ status: 'manual', failure_kind: '' })
          .where((task) => task.verdict.isNotNull())
      ),
      readModerationHealth()
    ])

    const stats: AdminModerationStats = {
      todayTotal,
      statusCounts: Object.fromEntries(
        statusGroups.map((group) => [group.status, group.total])
      ),
      tokensIn: tokenAgg.tokensIn ?? 0,
      tokensOut: tokenAgg.tokensOut ?? 0,
      worker,
      oldestPendingAt: toKunIsoDateOrNull(oldestPending.created),
      manualKindCounts: Object.fromEntries(
        manualKindGroups
          .filter((group) => group.failure_kind)
          .map((group) => [group.failure_kind, group.total])
      ),
      manualUnsureCount: manualUnsure,
      manualUnclassifiedCount:
        (manualKindGroups.find((group) => !group.failure_kind)?.total ?? 0) -
        manualUnsure
    }

    return stats
  }
})
