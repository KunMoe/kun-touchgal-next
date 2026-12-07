import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { patchCommentCreateSchema } from '~/validations/patch'
import {
  enqueueTextModeration,
  planTextModeration
} from '~/server/moderation/submit'
import { commentSubject } from '~/server/moderation/subject'
import { onCommentPublished } from '~/server/content/comment/publish'
import { kunTx } from '~/server/db/tx'
import { getResourceVisibilityWhere } from '~/server/viewer/contentVisibility'
import { invalidatePatchCommentCache } from '~/server/patch/comment/cache'
import { prepareCommentContent } from '~/server/patch/comment/html'
import { commentWriteSelect, toWrittenComment } from './_dto'
import { invalidatePatchContentCache } from '~/server/patch/cache'
import type { KunActor } from '~/constants/role'
import { COMMENT_STATUS } from '~/constants/contentStatus'
import { decideContentAction } from '~/utils/content/policy'

// 父评论能不能回复: 同一条规则在事务外的快照上与行锁下各判一次
const replyParentError = (
  parent: { status: number; user_id: number } | null | undefined,
  actor: KunActor
) => {
  const decision = decideContentAction(
    'comment',
    parent ?? null,
    actor,
    'reply'
  )
  return decision.ok ? null : decision.message
}

export const createPatchComment = async (
  input: z.infer<typeof patchCommentCreateSchema>,
  actor: KunActor
) => {
  const { uid } = actor
  let parentComment: {
    status: number
    user_id: number
    resource_id: number | null
  } | null = null
  if (input.parentId) {
    // patch_id 同查: 防跨补丁回复造出 patch_id 与 resource_id 互相矛盾的评论
    parentComment = await prisma.patch_comment.findFirst({
      where: { id: input.parentId, patch_id: input.patchId },
      select: { status: true, user_id: true, resource_id: true }
    })
    const parentError = replyParentError(parentComment, actor)
    if (parentError) {
      return parentError
    }
  }

  // 回复以父评论的 resource_id 为准, 忽略 body (防伪造把回复搬进/搬出资源评论区)
  const resourceId = input.parentId
    ? (parentComment?.resource_id ?? null)
    : (input.resourceId ?? null)
  // 顶层与回复都校验资源属于该 patch 且对评论者可见 (资源被隐藏后评论区随之关闭)
  if (resourceId) {
    const resource = await prisma.patch_resource.findFirst({
      where: {
        id: resourceId,
        patch_id: input.patchId,
        ...getResourceVisibilityWhere(actor)
      },
      select: { id: true }
    })
    if (!resource) {
      return '未找到该资源'
    }
  }

  const [prepared, moderation] = await Promise.all([
    prepareCommentContent(input.content),
    planTextModeration(commentSubject(input.content), { actor })
  ])
  if (typeof prepared === 'string') {
    return prepared
  }
  if (typeof moderation === 'string') {
    return moderation
  }

  const data = await kunTx(
    'comment.create',
    async (ctx) => {
      const { tx } = ctx
      // 事务外的预检之后, 资源或父评论可能被删、被隐藏。删除与隐藏的命令锁着这些行
      // (FOR UPDATE): 插入之前先取 FOR KEY SHARE, 排在它们之后就读到提交后的结果, 当场
      // 给出与预检相同的提示; 不取的话要等 INSERT 的外键检查才失败, 调用方看到的是 500。
      // 顺序与级联删除一致 (资源 → 补丁 → 评论): 先锁父评论的话, 删资源的事务锁着资源行
      // 去级联删评论, 这里锁着评论行去等资源行, 两边互等
      if (resourceId) {
        const resources = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM patch_resource WHERE id = ${resourceId} FOR KEY SHARE`
        if (!resources.length) {
          ctx.fail('未找到该资源')
        }
      }
      if (input.parentId) {
        // 补丁被整体删除时父评论随之消失, 由下面的父评论检查给出结果
        await tx.$executeRaw`SELECT id FROM patch WHERE id = ${input.patchId} FOR KEY SHARE`
        const [parent] = await tx.$queryRaw<
          Array<{ status: number; user_id: number }>
        >`
        SELECT status, user_id FROM patch_comment WHERE id = ${input.parentId} FOR KEY SHARE`
        const parentError = replyParentError(parent, actor)
        if (parentError) {
          ctx.fail(parentError)
        }
      }

      const created = await tx.patch_comment.create({
        data: {
          ...prepared,
          is_spoiler: input.isSpoiler,
          status: moderation.intercept
            ? COMMENT_STATUS.pending
            : COMMENT_STATUS.public,
          user_id: uid,
          patch_id: input.patchId,
          parent_id: input.parentId,
          resource_id: resourceId
        },
        // 与评论分页同一份投影: 响应会被前端整条换进评论树
        select: commentWriteSelect(input.patchId, uid)
      })

      if (moderation.queue) {
        await enqueueTextModeration(tx, moderation, {
          contentId: created.id,
          userId: uid
        })
      }

      // 回复的回复要上溯求根: 在事务里、拿着父评论的锁求
      return toWrittenComment(tx, created, prepared.content_html)
    },
    // 外键命中几乎都是 patch_id: 补丁的一级评论不取行锁, 补丁不存在或被并发删除时由
    // INSERT 发现。评论者自己被并发删号时 user_id 外键也会命中, 那时请求本身已无意义
    { violations: { P2003: '未找到 Galgame' } }
  )
  if (typeof data === 'string') {
    return data
  }

  await invalidatePatchCommentCache(input.patchId)
  // 新增评论改变 _count.comment, 失效补丁详情缓存 (M-05);
  // 资源评论不计入 _count.comment, 无需失效
  if (!resourceId) {
    await invalidatePatchContentCache(data.uniqueId).catch(() => undefined)
  }

  // 缓存先、通知后。被审核拦截的评论不发通知, 等它对他人可见时
  // (审核通过 / 申诉通过 / 管理员恢复) 再由同一个入口补发
  if (!moderation.intercept) {
    await onCommentPublished(data.id)
  }

  return data
}
