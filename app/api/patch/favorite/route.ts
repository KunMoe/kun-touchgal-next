import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { kunLog } from '~/lib/log.server'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { lockAdvisory } from '~/server/db/locks'
import { setPatchFavoriteSchema } from '~/validations/patch'
import { createDedupMessage } from '~/app/api/utils/message'
import { isFavoriteFolderVisibleTo } from '~/app/api/utils/contentVisibility'
import { invalidateUnread } from '~/app/api/message/unread/cache'
import {
  invalidatePatchFavoriteCache,
  invalidatePatchContentCache
} from '../cache'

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
    link: `/${patch.unique_id}?folderId=${input.folderId}`
  }

  // 按请求里的 isAdd 执行: 已在 / 已不在收藏夹里时 count 为 0, 是空操作, 通知不增不删。
  // createMany(skipDuplicates) / deleteMany 使并发的同一意图不会触发 P2002/P2025
  const response = await kunTx(
    'favorite.set',
    async (ctx) => {
      const { tx } = ctx
      // 串行化同一收藏夹的并发写入。期望状态加上 count 门控, 理论上不靠这把锁也不会重复记账,
      // 去掉它要先有真库的并发契约 (T54 切片 4)。folder 私有于用户, 按 folderId 串行不牵连跨用户/跨夹
      await lockAdvisory(tx, 'favoriteFolder', input.folderId)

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
