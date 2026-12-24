import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { gameRatingCreateSchema } from '~/validations/game'
import { recomputeGameRatingStat } from '~/server/game/rating/stat'
import { invalidateGameContentCache } from '~/server/game/cache'
import {
  enqueueTextModeration,
  planTextModeration
} from '~/server/moderation/submit'
import { ratingSubject } from '~/server/moderation/subject'
import { ratingViewerInclude, toGameRating } from './_dto'
import type { KunActor } from '~/constants/role'
import { RATING_STATUS } from '~/constants/contentStatus'

export const createGameRating = async (
  input: z.infer<typeof gameRatingCreateSchema>,
  actor: KunActor
) => {
  const { uid } = actor
  const { gameId, recommend, overall, playStatus, shortSummary, spoilerLevel } =
    input

  const exists = await prisma.orm.public.game_rating
    .where({ user_id: uid, game_id: gameId })
    .select('id')
    .first()
  if (exists) {
    return '您已经评价过该游戏'
  }

  const moderation = await planTextModeration(ratingSubject(shortSummary), {
    actor
  })
  if (typeof moderation === 'string') {
    return moderation
  }

  const data = await kunTx(
    'rating.create',
    async ({ tx }) => {
      const created = await tx.orm.public.game_rating
        .with(ratingViewerInclude(uid))
        .create({
          game_id: gameId,
          user_id: uid,
          recommend,
          overall,
          play_status: playStatus,
          short_summary: shortSummary,
          spoiler_level: spoilerLevel,
          status: moderation.intercept
            ? RATING_STATUS.pending
            : RATING_STATUS.public
        })

      if (moderation.queue) {
        await enqueueTextModeration(tx, moderation, {
          contentId: created.id,
          gameId,
          userId: uid
        })
      }

      await recomputeGameRatingStat(gameId, tx)
      return created
    },
    {
      violations: {
        // 上方 exists 预检在事务外, 并发双击 / 多标签页会双双通过预检, 靠唯一索引兜底.
        // 该事务内只有 game_rating 带唯一约束 (moderation_task 零 @@unique), 命中必为
        // 重复评价, 无需区分约束名
        unique: '您已经评价过该游戏',
        // game_id 外键: 预检只查 game_rating, 游戏不存在或被并发删除时命中
        foreignKey: '未找到 Galgame'
      }
    }
  )

  if (typeof data === 'string') {
    return data
  }

  // 事务提交后失效游戏详情缓存: ratingSummary 随评分统计变化 (M-05)
  await invalidateGameContentCache(data.game.unique_id).catch(() => undefined)

  return toGameRating(data)
}
