import * as z from 'zod'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { createGameCommentReportSchema } from '~/validations/game'
import { prisma } from '~/prisma'
import { kunViolationOf } from '~/server/db/violations'
import {
  decideContentAction,
  isCommentContainerVisible
} from '~/utils/content/policy'
import type { ContentViewer } from '~/utils/content/policy'

const createReport = async (
  input: z.infer<typeof createGameCommentReportSchema>,
  viewer: ContentViewer
) => {
  const { uid } = viewer
  const found = await prisma.orm.public.game_comment
    .where({ id: input.commentId })
    .select('id', 'user_id', 'game_id', 'status')
    .include('resource', (resource) => resource.select('status', 'user_id'))
    .first()
  if (found && found.game_id !== input.gameId) {
    return '评论不属于当前游戏'
  }
  const decision = decideContentAction('comment', found, viewer, 'report', {
    containerVisible: isCommentContainerVisible(found?.resource, viewer)
  })
  if (!decision.ok) {
    return decision.message
  }
  const comment = decision.row

  const existingReport = await prisma.orm.public.game_report
    .where({
      target_type: 'comment',
      comment_id: comment.id,
      sender_id: uid,
      status: 0
    })
    .select('id')
    .first()
  if (existingReport) {
    return '您已经举报过该评论，请等待管理员处理'
  }

  try {
    await prisma.orm.public.game_report.create({
      target_type: 'comment',
      reason: input.content,
      sender_id: uid,
      reported_user_id: comment.user_id,
      game_id: comment.game_id,
      comment_id: comment.id
    })
  } catch (error) {
    // 外键命中 = 评论在预检之后被删。删除命令锁着根评论与整棵回复子树, 这次插入要等
    // 它提交, 随后撞外键; 与预检的「评论不存在」同样处理
    if (kunViolationOf(error) === 'foreignKey') {
      return '评论不存在'
    }
    throw error
  }

  return {}
}

export const POST = kunRoute.post({
  auth: 'user',
  input: createGameCommentReportSchema,
  abuse: ['report.create'],
  handler: ({ input, actor }) => createReport(input, actor)
})
