import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminModerationPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import { decodeModerationTask } from '~/server/moderation/taskCodec'
import type { AdminModerationTask } from '~/types/api/admin'

// 管理端只需要展示用的几个字段。解不出来的任务不带任何文本 (卡片显示「(无文本)」,
// 也就没有「加入黑名单」按钮可点), 不让整页失败; 具体原因在 worker 转人工时写入
// reject_reason
const toAdminPayload = (task: {
  content_type: string
  payload: unknown
}): AdminModerationTask['payload'] => {
  const body = decodeModerationTask(task)
  if (!body) {
    return {}
  }
  if (body.contentType === 'avatar') {
    return {
      pendingLink: body.payload.pendingLink,
      archiveLink: body.payload.archiveLink
    }
  }
  // 展示的是用户提交的原文段, 不是任何派生文本: 管理员看到的与「加入黑名单」预填的
  // 都是读者能看到的字符。多段时逐行带上字段名; 只有一段 (评论、评价、签名与引入
  // 主体之前的旧任务) 时就是那段文字本身
  const text =
    body.segments.length === 1
      ? body.segments[0].value
      : body.segments
          .map((segment) => `${segment.label}: ${segment.value}`)
          .join('\n')
  return { text, name: body.name, bio: body.bio }
}

export const getModerationTasks = async (
  input: z.infer<typeof adminModerationPaginationSchema>
) => {
  const { status, failureKind } = input
  const where = {
    ...(status === 'all' ? {} : { status }),
    ...(failureKind === 'all' ? {} : { failure_kind: failureKind })
  }

  const [data, total] = await Promise.all([
    prisma.moderation_task.findMany({
      where,
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      include: {
        user: {
          select: {
            id: true,
            name: true,
            avatar: true
          }
        }
      }
    }),
    prisma.moderation_task.count({ where })
  ])

  // rating / resource 任务创建时写入 patch_id; comment 任务无 patch_id, 经 patch_comment 反查
  const patchIds = data.flatMap((task) =>
    task.patch_id !== null ? [task.patch_id] : []
  )
  const commentIds = data.flatMap((task) =>
    task.content_type === 'comment' && task.content_id !== null
      ? [task.content_id]
      : []
  )
  const [patches, comments] = await Promise.all([
    patchIds.length
      ? prisma.patch.findMany({
          where: { id: { in: patchIds } },
          select: { id: true, name: true, unique_id: true }
        })
      : [],
    commentIds.length
      ? prisma.patch_comment.findMany({
          where: { id: { in: commentIds } },
          select: {
            id: true,
            resource_id: true,
            patch: { select: { name: true, unique_id: true } }
          }
        })
      : []
  ])
  const patchMap = new Map(
    patches.map((p) => [p.id, { uniqueId: p.unique_id, name: p.name }])
  )
  const commentPatchMap = new Map(
    comments.map((c) => [
      c.id,
      { uniqueId: c.patch.unique_id, name: c.patch.name }
    ])
  )
  const commentResourceMap = new Map(comments.map((c) => [c.id, c.resource_id]))

  const resolvePatch = (task: (typeof data)[number]) => {
    if (task.patch_id !== null) {
      return patchMap.get(task.patch_id) ?? null
    }
    if (task.content_type === 'comment' && task.content_id !== null) {
      return commentPatchMap.get(task.content_id) ?? null
    }
    return null
  }

  const tasks: AdminModerationTask[] = data.map((task) => ({
    id: task.id,
    contentType: task.content_type,
    contentId: task.content_id,
    status: task.status,
    rejectCode: task.reject_code,
    rejectReason: task.reject_reason,
    payload: toAdminPayload(task),
    verdict: task.verdict,
    model: task.model,
    tokensIn: task.tokens_in,
    tokensOut: task.tokens_out,
    retry: task.retry,
    deferCount: task.defer_count,
    failureKind: task.failure_kind,
    dryRun: task.dry_run,
    user: task.user,
    commentResourceId:
      task.content_type === 'comment' && task.content_id !== null
        ? (commentResourceMap.get(task.content_id) ?? null)
        : null,
    patch: resolvePatch(task),
    created: toKunIsoDate(task.created),
    reviewed: toKunIsoDateOrNull(task.reviewed)
  }))

  return { tasks, total }
}
