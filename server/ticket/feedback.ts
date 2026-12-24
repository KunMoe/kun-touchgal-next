import { kunRequired } from '~/prisma/builder'
import { kunCount } from '~/server/db/rows'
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
  gameId: number
  content: string
}) => {
  const game = await prisma.orm.public.game
    .where({ id: input.gameId })
    .select('id')
    .first()
  if (!game) {
    return '未找到 Galgame'
  }
  await prisma.orm.public.user_feedback.create({
    user_id: input.uid,
    game_id: game.id,
    content: input.content
  })
  return {}
}

export const listFeedback = async (input: { page: number; limit: number }) => {
  const [rows, total] = await Promise.all([
    prisma.orm.public.user_feedback
      .select('id', 'content', 'status', 'handler_reply', 'created')
      .include('user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('game', (game) => game.select('unique_id', 'name'))
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(prisma.orm.public.user_feedback)
  ])

  const feedbacks: AdminFeedback[] = rows.map((row) => ({
    id: row.id,
    content: row.content,
    status: row.status as FeedbackStatus,
    reply: row.handler_reply,
    user: row.user,
    game: row.game
      ? { uniqueId: row.game.unique_id, name: row.game.name }
      : null,
    created: toKunIsoDate(row.created)
  }))
  return { feedbacks, total }
}
