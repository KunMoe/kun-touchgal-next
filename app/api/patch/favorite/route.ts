import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { setPatchFavoriteSchema } from '~/validations/patch'
import { createDedupMessage } from '~/server/message/message'
import { isFavoriteFolderVisibleTo } from '~/server/viewer/contentVisibility'
import { invalidateUnread } from '~/server/message/unread/cache'
import { buildFavoriteNotificationLink } from '~/utils/patch/patchLink'
import {
  invalidatePatchFavoriteCache,
  invalidatePatchContentCache
} from '~/server/patch/cache'

const setPatchFavorite = async (
  input: z.infer<typeof setPatchFavoriteSchema>,
  uid: number
) => {
  const [patch, folder] = await Promise.all([
    prisma.patch.findUnique({
      where: { id: input.patchId },
      select: { user_id: true, name: true, unique_id: true }
    }),
    prisma.user_patch_favorite_folder.findUnique({
      where: { id: input.folderId },
      select: { user_id: true, is_public: true }
    })
  ])
  if (!patch) {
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
    content: patch.name,
    sender_id: uid,
    recipient_id: patch.user_id,
    link: buildFavoriteNotificationLink(patch.unique_id, input.folderId)
  }

  // 按请求里的 isAdd 执行: 已在 / 已不在收藏夹里时 count 为 0, 是空操作, 通知不增不删。
  // createMany(skipDuplicates) / deleteMany 使并发的同一意图不会触发 P2002/P2025。并发的请求
  // 不另加锁: 同一 (收藏夹, Galgame) 上 count 为 1 的事务由关系表的复合唯一约束排成先后, 前一个
  // 提交之后后一个才动通知 (真库契约在 __tests__/route.db.test.ts)。原来按收藏夹串行的 481003
  // 通告锁是为 toggle 留的, 已退役, 不要加回来
  const response = await kunTx(
    'favorite.set',
    async (ctx) => {
      const { tx } = ctx
      // 取消收藏删掉关系行之后, 计数触发器在同一条语句里去改 patch 行: 先对 patch 行取
      // KEY SHARE (LOCK_PROTOCOL 规则 P 的例外), 不拿着关系行去等它。游戏已被删掉的话在这里
      // 就知道, 不再往下走
      const pinned = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM patch WHERE id = ${input.patchId} FOR KEY SHARE`
      if (!pinned.length) {
        ctx.fail('未找到 Galgame')
      }

      if (!input.isAdd) {
        const removed = await tx.user_patch_favorite_folder_relation.deleteMany(
          {
            where: {
              folder_id: input.folderId,
              patch_id: input.patchId
            }
          }
        )
        if (removed.count > 0 && patch.user_id !== uid) {
          await tx.user_message.deleteMany({
            where: {
              type: 'favorite',
              sender_id: uid,
              recipient_id: patch.user_id,
              link: messageData.link
            }
          })
        }
        // 按钮态是「在用户任一收藏夹内」的跨夹聚合, 单夹的结果推不出, 事务内回查
        const remaining =
          await tx.user_patch_favorite_folder_relation.findFirst({
            where: { patch_id: input.patchId, folder: { user_id: uid } },
            select: { id: true }
          })
        return { added: false, isFavorite: Boolean(remaining) }
      }

      const created = await tx.user_patch_favorite_folder_relation.createMany({
        data: {
          folder_id: input.folderId,
          patch_id: input.patchId
        },
        skipDuplicates: true
      })
      // 通知带着收藏者的身份: 作者看不到这个收藏夹 (私密) 就不发。取消收藏时上面按链接
      // 删通知不看这一条, 收藏之后才改成私密的那条通知也照样清掉
      if (
        created.count > 0 &&
        patch.user_id !== uid &&
        isFavoriteFolderVisibleTo(folder, patch.user_id)
      ) {
        await createDedupMessage(messageData, tx)
      }
      return { added: true, isFavorite: true }
    },
    // 事务内任一外键的引用行被并发删除都会命中约束, 无法区分是哪一条, 返回通用文案
    { violations: { P2003: '收藏失败, 请重试' } }
  )
  if (typeof response === 'string') {
    return response
  }

  // 缓存失效失败不影响收藏结果。补丁内容缓存的失效失败已在 delPatchContentCacheKeys 里记过
  await Promise.all([
    invalidatePatchFavoriteCache(patch.unique_id, uid).catch((error) =>
      kunLog(
        'cache.invalidate_failed',
        { ns: 'patch:favorite', op: 'set' },
        error
      )
    ),
    invalidatePatchContentCache(patch.unique_id).catch(() => undefined)
  ])

  // 提交后失效补丁作者未读缓存 (L-01): 收藏发通知 / 取消收藏删通知都改变其未读态,
  // 事务内失效会被并发读回填旧值; 自收藏不产生通知
  if (patch.user_id !== uid) {
    await invalidateUnread(patch.user_id).catch(() => undefined)
  }

  return response
}

export const PUT = kunRoute.put({
  auth: 'user',
  input: setPatchFavoriteSchema,
  handler: ({ input, actor }) => setPatchFavorite(input, actor.uid)
})
