import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { kunTx } from '~/server/db/tx'
import { blockedTagSchema } from '~/validations/user'
import {
  appendBlockedTagId,
  MAX_BLOCKED_TAG_IDS,
  removeBlockedTagId
} from '~/utils/blockedTag'
import { invalidateUserSession } from '~/server/auth/sessionCache'

const getBlockedTags = async (uid: number) => {
  const user = await prisma.user.findUnique({
    where: { id: uid },
    select: { blocked_tag_ids: true }
  })
  if (!user) {
    return '未找到用户'
  }
  if (!user.blocked_tag_ids.length) {
    return []
  }

  const tags = await prisma.patch_tag.findMany({
    where: { id: { in: user.blocked_tag_ids } },
    select: {
      id: true,
      name: true,
      count: true,
      alias: true
    }
  })

  const tagMap = new Map(tags.map((tag) => [tag.id, tag]))

  return user.blocked_tag_ids.map((id) => tagMap.get(id)).filter((tag) => !!tag)
}

const addBlockedTag = async (uid: number, tagId: number) => {
  const result = await kunTx('user.blockedTag.add', async (ctx) => {
    const { tx } = ctx
    // 先对目标标签取 FOR KEY SHARE (与 deleteTag 的「patch_tag → user」同向, 见 LOCK_PROTOCOL),
    // 拦住「存在性校验与写回之间标签被删」把死 id 塞进 blocked_tag_ids 的窗口
    const [tag] = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM "patch_tag" WHERE id = ${tagId}::int FOR KEY SHARE`
    if (!tag) {
      ctx.fail('未找到标签')
    }

    // 锁住本人 user 行再读数组: 与 deleteTag 触发器、本人并发增删串行,
    // 防止旧快照覆盖把刚被清理掉的死 id 写回, 同时让 400 上限在并发下成立
    const [user] = await tx.$queryRaw<{ blocked_tag_ids: number[] | null }[]>`
      SELECT blocked_tag_ids FROM "user" WHERE id = ${uid}::int FOR NO KEY UPDATE`
    if (!user) {
      ctx.fail('未找到用户')
    }

    const blockedTagIds = appendBlockedTagId(user.blocked_tag_ids ?? [], tagId)
    // 闸门放在 append 之后并用 >: append 对已屏蔽的 id 返回原数组、长度不变,
    // 满额时重复屏蔽同一标签因而保持幂等成功
    if (blockedTagIds.length > MAX_BLOCKED_TAG_IDS) {
      ctx.fail(`最多只能屏蔽 ${MAX_BLOCKED_TAG_IDS} 个标签`)
    }

    const updatedUser = await tx.user.update({
      where: { id: uid },
      data: {
        blocked_tag_ids: {
          set: blockedTagIds
        }
      },
      select: {
        blocked_tag_ids: true
      }
    })
    return { blockedTagIds: updatedUser.blocked_tag_ids }
  })
  if (typeof result === 'string') {
    return result
  }
  await invalidateUserSession(uid)

  return result
}

const deleteBlockedTag = async (uid: number, tagId: number) => {
  const result = await kunTx('user.blockedTag.delete', async (ctx) => {
    const { tx } = ctx
    const [user] = await tx.$queryRaw<{ blocked_tag_ids: number[] | null }[]>`
      SELECT blocked_tag_ids FROM "user" WHERE id = ${uid}::int FOR NO KEY UPDATE`
    if (!user) {
      ctx.fail('未找到用户')
    }

    const updatedUser = await tx.user.update({
      where: { id: uid },
      data: {
        blocked_tag_ids: {
          set: removeBlockedTagId(user.blocked_tag_ids ?? [], tagId)
        }
      },
      select: {
        blocked_tag_ids: true
      }
    })
    return { blockedTagIds: updatedUser.blocked_tag_ids }
  })
  if (typeof result === 'string') {
    return result
  }
  await invalidateUserSession(uid)

  return result
}

export const GET = kunRoute.get({
  auth: 'user',
  handler: async ({ actor: payload }) => getBlockedTags(payload.uid)
})

export const POST = kunRoute.post({
  auth: 'user',
  input: blockedTagSchema,
  handler: async ({ input, actor: payload }) =>
    addBlockedTag(payload.uid, input.tagId)
})

export const DELETE = kunRoute.delete({
  auth: 'user',
  input: blockedTagSchema,
  handler: async ({ input, actor: payload }) =>
    deleteBlockedTag(payload.uid, input.tagId)
})
