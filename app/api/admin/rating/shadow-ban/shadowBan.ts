import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { recordAdminAudit } from '~/server/audit/adminAudit'
import { RATING_STATUS, contentStatusLabel } from '~/constants/contentStatus'
import { transitionRatings } from '~/server/content/rating/transition'
import { adminUpdateRatingShadowBanSchema } from '~/validations/admin'
import { RATING_TRANSITIONS } from '~/utils/content/transitions'
import type { KunActor } from '~/constants/role'

const statusLabel = (status: number) => contentStatusLabel('rating', status)

export const updateRatingShadowBan = async (
  input: z.infer<typeof adminUpdateRatingShadowBanSchema>,
  actor: KunActor
) => {
  const { ratingId, status } = input

  const rating = await prisma.orm.public.game_rating
    .where({ id: ratingId })
    .select('id', 'status')
    .include('user', (user) => kunRequired(user.select('name')))
    .first()
  if (!rating) {
    return '未找到该评价'
  }
  if (rating.status === status) {
    return `该评价已处于${statusLabel(status)}状态`
  }

  const failure = await kunTx('admin.rating.shadowBan', async (ctx) => {
    // 管理员的裁决是最终的, 在途的审核任务一并作废 (dry_run 评估保留)。评分统计由
    // 命令在同一事务里重算
    const [moved] = await transitionRatings(ctx, [ratingId], {
      ...RATING_TRANSITIONS[
        status === RATING_STATUS.hidden ? 'hide' : 'unhide'
      ],
      openTasks: 'cancel-keep-dry-run'
    })
    // 上面判的是事务外快照; 行锁下已是目标状态, 或已被删除
    if (!moved) {
      const exists = await ctx.tx.orm.public.game_rating
        .where({ id: ratingId })
        .select('id')
        .first()
      return ctx.fail(
        exists ? `该评价已处于${statusLabel(status)}状态` : '未找到该评价'
      )
    }

    await recordAdminAudit(ctx.tx, actor, {
      action: 'rating.status',
      summary: `管理员 ${actor.name} 将用户 ${rating.user.name} 的评价 (ID: ${ratingId}) 状态由 ${statusLabel(moved.from)} 修改为 ${statusLabel(status)}`
    })
  })
  return failure ?? {}
}
