import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { kunTx } from '~/server/db/tx'
import { recordKunChanges } from '~/server/cache/publish'
import {
  bumpGameFavoriteCacheVersion,
  invalidateGameFavoriteCaches
} from '~/server/game/cache'
import type { favoriteFolderIdSchema } from '~/validations/user'

const GAME_FAVORITE_EXACT_INVALIDATE_LIMIT = 500

export const deleteFolder = async (
  input: z.infer<typeof favoriteFolderIdSchema>,
  uid: number
) => {
  const folder = await prisma.user_game_favorite_folder.findUnique({
    where: { id: input.folderId }
  })
  if (!folder) {
    return '未找到该收藏夹'
  }
  if (folder.user_id !== uid) {
    return '您没有权限删除该收藏夹'
  }

  const relations = await prisma.user_game_favorite_folder_relation.findMany({
    where: { folder_id: input.folderId },
    select: {
      game: {
        select: {
          unique_id: true
        }
      }
    },
    take: GAME_FAVORITE_EXACT_INVALIDATE_LIMIT + 1
  })
  const truncated = relations.length > GAME_FAVORITE_EXACT_INVALIDATE_LIMIT

  // 收藏关系随级联消失, 所以游戏在删除之前读; 只取 id, 不受上面的精确失效上限限制。
  // retry: 2: 级联删掉收藏关系行之后, 计数触发器逐个去改 game 行, 会与拿着 game 行的事务互等
  // (LOCK_PROTOCOL 里仍开着的 R6), 被数据库判死锁回滚时重放。回调只写库, 重放是安全的
  await kunTx(
    'favorite.folder.delete',
    async (ctx) => {
      const removed = await ctx.tx.user_game_favorite_folder_relation.findMany({
        where: { folder_id: input.folderId },
        select: { game_id: true }
      })
      await ctx.tx.user_game_favorite_folder.delete({
        where: { id: input.folderId }
      })
      recordKunChanges(ctx, [
        {
          kind: 'favoritesRemoved',
          gameIds: removed.map((relation) => relation.game_id)
        }
      ])
    },
    { retry: 2 }
  )

  // 缓存失效失败不影响删除结果 (版本跳变永不抛, 失败自己记日志)
  if (truncated) {
    await bumpGameFavoriteCacheVersion(uid)
  } else {
    try {
      await invalidateGameFavoriteCaches(
        relations.map((relation) => relation.game.unique_id),
        uid
      )
    } catch (error) {
      kunLog(
        'cache.invalidate_failed',
        { ns: 'game:favorite', op: 'del' },
        error
      )
    }
  }

  return {}
}
