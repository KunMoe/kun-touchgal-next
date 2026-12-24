import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { toTermItem } from '~/server/term/item'
import { blockedTagSchema } from '~/validations/user'
import {
  appendBlockedTagId,
  MAX_BLOCKED_TAG_IDS,
  removeBlockedTagId
} from '~/utils/blockedTag'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import type { KunTx } from '~/prisma/index'

const getBlockedTags = async (uid: number) => {
  const user = await prisma.orm.public.user
    .where({ id: uid })
    .select('blocked_tag_ids')
    .first()
  if (!user) {
    return '未找到用户'
  }
  const blockedTagIds = kunList(user.blocked_tag_ids)
  if (!blockedTagIds.length) {
    return []
  }

  const tags = await prisma.orm.public.game_tag
    .where((tag) => tag.id.in(blockedTagIds))
    .select('id', 'name', 'count', 'alias')
    .all()

  const tagMap = new Map(tags.map((tag) => [tag.id, toTermItem(tag)]))

  return blockedTagIds.map((id) => tagMap.get(id)).filter((tag) => !!tag)
}

// 锁住本人 user 行再读数组: 与 deleteTag 触发器、本人并发增删串行, 防止旧快照覆盖把刚被清理掉的
// 死 id 写回, 同时让 400 上限在并发下成立
const lockOwnBlockedTags = (tx: KunTx, uid: number) =>
  tx.orm.public.user
    .where({ id: uid })
    .select('blocked_tag_ids')
    .forNoKeyUpdate()
    .first()

const addBlockedTag = async (uid: number, tagId: number) => {
  const result = await kunTx('user.blockedTag.add', async (ctx) => {
    const { tx } = ctx
    // 先对目标标签取 FOR KEY SHARE (与 deleteTag 的「game_tag → user」同向, 见 LOCK_PROTOCOL),
    // 拦住「存在性校验与写回之间标签被删」把死 id 塞进 blocked_tag_ids 的窗口
    const tag = await tx.orm.public.game_tag
      .where({ id: tagId })
      .select('id')
      .forKeyShare()
      .first()
    if (!tag) {
      return ctx.fail('未找到标签')
    }

    const user = await lockOwnBlockedTags(tx, uid)
    if (!user) {
      return ctx.fail('未找到用户')
    }

    const blockedTagIds = appendBlockedTagId(
      kunList(user.blocked_tag_ids),
      tagId
    )
    // 闸门放在 append 之后并用 >: append 对已屏蔽的 id 返回原数组、长度不变,
    // 满额时重复屏蔽同一标签因而保持幂等成功
    if (blockedTagIds.length > MAX_BLOCKED_TAG_IDS) {
      ctx.fail(`最多只能屏蔽 ${MAX_BLOCKED_TAG_IDS} 个标签`)
    }

    const updatedUser = kunExisting(
      await tx.orm.public.user
        .where({ id: uid })
        .select('blocked_tag_ids')
        .updateFirst({ blocked_tag_ids: blockedTagIds })
    )
    return { blockedTagIds: kunList(updatedUser.blocked_tag_ids) }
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
    const user = await lockOwnBlockedTags(tx, uid)
    if (!user) {
      return ctx.fail('未找到用户')
    }

    const updatedUser = kunExisting(
      await tx.orm.public.user
        .where({ id: uid })
        .select('blocked_tag_ids')
        .updateFirst({
          blocked_tag_ids: removeBlockedTagId(
            kunList(user.blocked_tag_ids),
            tagId
          )
        })
    )
    return { blockedTagIds: kunList(updatedUser.blocked_tag_ids) }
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
