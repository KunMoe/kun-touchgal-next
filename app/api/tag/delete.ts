import { prisma } from '~/prisma/index'
import { invalidateUserSessions } from '~/server/auth/sessionCache'
import { kunTx } from '~/server/db/tx'
import { recordKunChanges } from '~/server/cache/publish'
import { invalidateTagListCache } from '~/server/tag/cache'
import {
  enqueueSearchOutboxBatch,
  kickSearchOutboxDrain
} from '~/server/search/sync'

export const deleteTag = async (tagId: number) => {
  const tag = await prisma.patch_tag.findUnique({
    where: { id: tagId }
  })
  if (!tag) {
    return '未找到对应的标签'
  }

  // 索引文档内嵌标签名与 tagIds，FK Cascade 会随删除清掉关系行，因此关联 patch
  // 必须在删除前读取；删除与入队原子提交，消费者按 DB 最新状态重建文档。
  // user.blocked_tag_ids 由 patch_tag 的 AFTER DELETE 触发器 (0034) 按 user.id 升序清理；
  // 先锁住 patch_tag (FOR UPDATE) 再收集关联 patch 与屏蔽了该标签的用户，挡住并发
  // addBlockedTag (patch_tag KS → user NKU，见 LOCK_PROTOCOL) 与并发绑标签，
  // 提交后立即失效受影响用户的会话缓存
  const deleted = await kunTx(
    'tag.delete',
    async (ctx) => {
      const { tx } = ctx
      const locked = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "patch_tag" WHERE id = ${tagId}::int FOR UPDATE`
      if (!locked.length) {
        ctx.fail('未找到对应的标签')
      }
      const relations = await tx.patch_tag_relation.findMany({
        where: { tag_id: tagId },
        select: { patch_id: true }
      })
      const affectedUsers = await tx.$queryRaw<{ id: number }[]>`
        SELECT id
        FROM "user"
        WHERE cardinality("blocked_tag_ids") > 0
          AND "blocked_tag_ids" && ARRAY[${tagId}::int]`
      await tx.patch_tag.delete({
        where: { id: tagId }
      })
      const patchIds = relations.map((relation) => relation.patch_id)
      const affectedUserIds = affectedUsers.map((user) => user.id)
      await enqueueSearchOutboxBatch(tx, patchIds)
      recordKunChanges(ctx, [
        { kind: 'taxonomyDeleted', taxonomy: 'tag', patchIds }
      ])
      if (affectedUserIds.length > 0) {
        ctx.afterCommit('userSessions', () =>
          invalidateUserSessions(affectedUserIds)
        )
      }
      return { patchIds }
    },
    { retry: 2 }
  )
  if (typeof deleted === 'string') {
    return deleted
  }
  await invalidateTagListCache()
  if (deleted.patchIds.length > 0) {
    kickSearchOutboxDrain()
  }

  return {}
}
