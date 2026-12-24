import { RATING_STATUS } from '~/constants/contentStatus'
import { recomputeGameRatingStats } from '~/server/game/rating/stat'
import { settleOpenTasks } from '~/server/content/derivatives'
import { recordContentChanges } from '~/server/content/changes'
import type { KunUpdate } from '~/prisma/builder'
import type { RatingStatus } from '~/constants/contentStatus'
import type { OpenTasksPolicy } from '~/server/content/derivatives'
import type { KunTxContext } from '~/server/db/tx'

// 评价的状态迁移。返回锁下真正发生迁移的行 (连同迁移前的状态)。
// 锁序固定为「评价行 → 审核任务」, 与审核裁决、删除一致
export const transitionRatings = async (
  ctx: KunTxContext,
  ids: number[],
  options: {
    from: readonly RatingStatus[]
    to: RatingStatus
    // 随状态一起写的字段 (申诉通过时写回申诉的短评)
    data?: Omit<KunUpdate<'game_rating'>, 'status'>
    openTasks: OpenTasksPolicy
  }
) => {
  const { tx } = ctx
  const locked = (await tx.orm.public.game_rating
    .where((rating) => rating.id.in(ids))
    .select('id', 'game_id', 'status')
    .orderBy((rating) => rating.id.asc())
    .forUpdate()
    .all()) as Array<{ id: number; game_id: number; status: RatingStatus }>
  const moving = locked.filter((row) => options.from.includes(row.status))
  if (!moving.length) {
    return []
  }
  const movingIds = moving.map((row) => row.id)

  // 行已在锁下按 from 过滤过; where 里的 status 是双保险
  await tx.orm.public.game_rating
    .where((rating) => rating.id.in(movingIds))
    .where((rating) => rating.status.in([...options.from]))
    .updateAndCount({ ...options.data, status: options.to })
  await settleOpenTasks(tx, 'rating', movingIds, options.openTasks)

  // 统计只算公开评价: 进出公开集的迁移才需要重算
  await recomputeGameRatingStats(
    moving
      .filter(
        (row) =>
          row.status === RATING_STATUS.public ||
          options.to === RATING_STATUS.public
      )
      .map((row) => row.game_id),
    tx
  )

  recordContentChanges(
    ctx,
    moving.map((row) => ({
      kind: 'rating',
      gameId: row.game_id,
      before: row.status,
      after: options.to,
      scoreChanged: false
    }))
  )
  return moving.map((row) => ({ id: row.id, from: row.status }))
}
