import * as z from 'zod'
import { kunRequired } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { adminReportPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'
import { commentExcerpt } from '~/server/game/comment/html'
import type { AdminReport, AdminReportTargetType } from '~/types/api/admin'

export const getReport = async (
  input: z.infer<typeof adminReportPaginationSchema>
) => {
  const { tab, targetType } = input

  const matched = prisma.orm.public.game_report
    .where({ target_type: targetType })
    .where((report) =>
      tab === 'pending' ? report.status.eq(0) : report.status.in([2, 3])
    )

  const [data, total] = await Promise.all([
    matched
      .include('sender', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('reported_user', (user) =>
        kunRequired(user.select('id', 'name', 'avatar'))
      )
      .include('handler', (user) => user.select('id', 'name', 'avatar'))
      .include('game', (game) =>
        kunRequired(game.select('id', 'unique_id', 'name'))
      )
      .include('comment', (comment) =>
        comment.select(
          'id',
          'content',
          'content_html',
          'content_html_version',
          'resource_id'
        )
      )
      .include('rating', (rating) =>
        rating.select(
          'id',
          'short_summary',
          'overall',
          'recommend',
          'play_status'
        )
      )
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const reports: AdminReport[] = data.map((report) => ({
    id: report.id,
    targetType: report.target_type as AdminReportTargetType,
    status: report.status,
    reason: report.reason,
    handlerReply: report.handler_reply,
    handledAt: toKunIsoDateOrNull(report.handled_at),
    created: toKunIsoDate(report.created),
    sender: report.sender,
    reportedUser: report.reported_user,
    handler: report.handler,
    game: {
      id: report.game.id,
      uniqueId: report.game.unique_id,
      name: report.game.name
    },
    comment: report.comment
      ? {
          id: report.comment.id,
          // 审核要看到读者点得到的地址, 取 audit 投影
          contentPreview: commentExcerpt(report.comment, 300, 'audit'),
          resourceId: report.comment.resource_id
        }
      : null,
    rating: report.rating
      ? {
          id: report.rating.id,
          shortSummary: report.rating.short_summary,
          overall: report.rating.overall,
          recommend: report.rating.recommend,
          playStatus: report.rating.play_status
        }
      : null
  }))

  return { reports, total }
}
