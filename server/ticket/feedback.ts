import { prisma } from '~/prisma/index'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import type { FeedbackStatus } from '~/constants/ticket'
import type { AdminFeedback } from '~/types/api/admin'

// 用户反馈 (user_feedback) 的提交与后台列表。游戏与正文分列保存, 处理时直接引用正文, 不再从
// 拼接的文本里反解。处理 (带管理审计) 写在 app/api/admin/feedback/handle/route.ts, 理由见
// creatorApplication.ts 的 readCreatorApplicant

export const submitFeedback = async (input: {
  uid: number
  patchId: number
  content: string
}) => {
  const patch = await prisma.patch.findUnique({
    where: { id: input.patchId },
    select: { id: true }
  })
  if (!patch) {
    return '未找到 Galgame'
  }
  await prisma.user_feedback.create({
    data: {
      user_id: input.uid,
      patch_id: patch.id,
      content: input.content
    }
  })
  return {}
}

export const listFeedback = async (input: { page: number; limit: number }) => {
  const [rows, total] = await Promise.all([
    prisma.user_feedback.findMany({
      select: {
        id: true,
        content: true,
        status: true,
        handler_reply: true,
        created: true,
        user: { select: { id: true, name: true, avatar: true } },
        patch: { select: { unique_id: true, name: true } }
      },
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }])
    }),
    prisma.user_feedback.count()
  ])

  const feedbacks: AdminFeedback[] = rows.map((row) => ({
    id: row.id,
    content: row.content,
    status: row.status as FeedbackStatus,
    reply: row.handler_reply,
    user: row.user,
    patch: row.patch
      ? { uniqueId: row.patch.unique_id, name: row.patch.name }
      : null,
    created: toKunIsoDate(row.created)
  }))
  return { feedbacks, total }
}
