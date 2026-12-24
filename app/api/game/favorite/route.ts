import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { setGameFavoriteSchema } from '~/validations/game'
import { createDedupMessage } from '~/server/message/message'
import { isFavoriteFolderVisibleTo } from '~/server/viewer/contentVisibility'
import { invalidateUnread } from '~/server/message/unread/cache'
import { buildFavoriteNotificationLink } from '~/utils/game/gameLink'
import {
  invalidateGameFavoriteCache,
  invalidateGameContentCache
} from '~/server/game/cache'

const setGameFavorite = async (
  input: z.infer<typeof setGameFavoriteSchema>,
  uid: number
) => {
  const [game, folder] = await Promise.all([
    prisma.orm.public.game
      .where({ id: input.gameId })
      .select('user_id', 'name', 'unique_id')
      .first(),
    prisma.orm.public.user_game_favorite_folder
      .where({ id: input.folderId })
      .select('user_id', 'is_public')
      .first()
  ])
  if (!game) {
    return '未找到 Galgame'
  }
  if (!folder) {
    return '未找到收藏文件夹'
  }
  if (folder.user_id !== uid) {
    return '这不是您的收藏夹'
  }

  const messageData = {
    type: 'favorite' as const,
    content: game.name,
    sender_id: uid,
    recipient_id: game.user_id,
    link: buildFavoriteNotificationLink(game.unique_id, input.folderId)
  }

  // 按请求里的 isAdd 执行: 已在 / 已不在收藏夹里时命中 0 行, 是空操作, 通知不增不删。
  // 插入跳过已存在的 (onConflict: 'skip'), 删除按条件: 并发的同一意图不会撞唯一约束。并发的请求
  // 不另加锁: 同一 (收藏夹, Galgame) 上写到 1 行的事务由关系表的复合唯一约束排成先后, 前一个
  // 提交之后后一个才动通知 (真库契约在 __tests__/route.db.test.ts)。原来按收藏夹串行的 481003
  // 通告锁是为 toggle 留的, 已退役, 不要加回来
  const response = await kunTx(
    'favorite.set',
    async (ctx) => {
      const { tx } = ctx
      // 取消收藏删掉关系行之后, 计数触发器在同一条语句里去改 game 行: 先对 game 行取
      // KEY SHARE (LOCK_PROTOCOL 规则 P 的例外), 不拿着关系行去等它。游戏已被删掉的话在这里
      // 就知道, 不再往下走
      const pinned = await tx.orm.public.game
        .where({ id: input.gameId })
        .select('id')
        .forKeyShare()
        .first()
      if (!pinned) {
        ctx.fail('未找到 Galgame')
      }

      if (!input.isAdd) {
        const removed = await tx.orm.public.user_game_favorite_folder_relation
          .where({ folder_id: input.folderId, game_id: input.gameId })
          .deleteAndCount()
        if (removed > 0 && game.user_id !== uid) {
          await tx.orm.public.user_message
            .where({
              type: 'favorite',
              sender_id: uid,
              recipient_id: game.user_id,
              link: messageData.link
            })
            .deleteAndCount()
        }
        // 按钮态是「在用户任一收藏夹内」的跨夹聚合, 单夹的结果推不出, 事务内回查
        const remaining = await tx.orm.public.user_game_favorite_folder_relation
          .where({ game_id: input.gameId })
          .where((favorite) => favorite.folder.some({ user_id: uid }))
          .select('id')
          .first()
        return { added: false, isFavorite: Boolean(remaining) }
      }

      const created =
        await tx.orm.public.user_game_favorite_folder_relation.createAndCount(
          [{ folder_id: input.folderId, game_id: input.gameId }],
          { onConflict: 'skip' }
        )
      // 通知带着收藏者的身份: 作者看不到这个收藏夹 (私密) 就不发。取消收藏时上面按链接
      // 删通知不看这一条, 收藏之后才改成私密的那条通知也照样清掉
      if (
        created > 0 &&
        game.user_id !== uid &&
        isFavoriteFolderVisibleTo(folder, game.user_id)
      ) {
        await createDedupMessage(messageData, tx)
      }
      return { added: true, isFavorite: true }
    },
    // 事务内任一外键的引用行被并发删除都会命中约束, 无法区分是哪一条, 返回通用文案
    { violations: { foreignKey: '收藏失败, 请重试' } }
  )
  if (typeof response === 'string') {
    return response
  }

  // 缓存失效失败不影响收藏结果。游戏内容缓存的失效失败已在 delGameContentCacheKeys 里记过
  await Promise.all([
    invalidateGameFavoriteCache(game.unique_id, uid).catch((error) =>
      kunLog(
        'cache.invalidate_failed',
        { ns: 'game:favorite', op: 'set' },
        error
      )
    ),
    invalidateGameContentCache(game.unique_id).catch(() => undefined)
  ])

  // 提交后失效游戏作者未读缓存 (L-01): 收藏发通知 / 取消收藏删通知都改变其未读态,
  // 事务内失效会被并发读回填旧值; 自收藏不产生通知
  if (game.user_id !== uid) {
    await invalidateUnread(game.user_id).catch(() => undefined)
  }

  return response
}

export const PUT = kunRoute.put({
  auth: 'user',
  input: setGameFavoriteSchema,
  handler: ({ input, actor }) => setGameFavorite(input, actor.uid)
})
