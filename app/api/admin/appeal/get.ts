import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { adminAppealPaginationSchema } from '~/validations/admin'
import { kunPageSlice } from '~/server/db/offsetPage'
import { toKunIsoDate } from '~/utils/isoDate'
import {
  COMMENT_STATUS,
  RATING_STATUS,
  RESOURCE_STATUS
} from '~/constants/contentStatus'
import {
  APPEAL_LINK_SELECT,
  getAppealModelName
} from '~/server/moderation/appeal'
import type { AdminAppealItem, AppealPayload } from '~/types/api/appeal'

export const getAppeals = async (
  input: z.infer<typeof adminAppealPaginationSchema>
) => {
  const { status } = input
  const where = status === 'all' ? {} : { status }

  const [data, total] = await Promise.all([
    prisma.moderation_appeal.findMany({
      where,
      ...kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]),
      include: {
        user: {
          select: {
            id: true,
            name: true,
            avatar: true
          }
        },
        task: { select: { reject_reason: true } }
      }
    }),
    prisma.moderation_appeal.count({ where })
  ])

  const idsOf = (type: string) =>
    data
      .filter((appeal) => appeal.content_type === type)
      .map((appeal) => appeal.content_id)

  const gameSelect = { select: { name: true, unique_id: true } }
  const [comments, ratings, resources] = await Promise.all([
    prisma.game_comment.findMany({
      where: { id: { in: idsOf('comment') } },
      select: { id: true, content: true, status: true, game: gameSelect }
    }),
    prisma.game_rating.findMany({
      where: { id: { in: idsOf('rating') } },
      select: {
        id: true,
        short_summary: true,
        status: true,
        game: gameSelect
      }
    }),
    prisma.game_resource.findMany({
      where: { id: { in: idsOf('resource') } },
      select: {
        id: true,
        name: true,
        note: true,
        type: true,
        model_name: true,
        status: true,
        links: { orderBy: { sort_order: 'asc' }, select: APPEAL_LINK_SELECT },
        game: gameSelect
      }
    })
  ])

  const hiddenKeys = new Set<string>()
  const originalMap = new Map<string, AppealPayload>()
  const gameMap = new Map<string, { uniqueId: string; name: string }>()
  for (const comment of comments) {
    if (comment.status === COMMENT_STATUS.hidden) {
      hiddenKeys.add(`comment:${comment.id}`)
    }
    originalMap.set(`comment:${comment.id}`, { text: comment.content })
    gameMap.set(`comment:${comment.id}`, {
      uniqueId: comment.game.unique_id,
      name: comment.game.name
    })
  }
  for (const rating of ratings) {
    if (rating.status === RATING_STATUS.hidden) {
      hiddenKeys.add(`rating:${rating.id}`)
    }
    originalMap.set(`rating:${rating.id}`, { text: rating.short_summary })
    gameMap.set(`rating:${rating.id}`, {
      uniqueId: rating.game.unique_id,
      name: rating.game.name
    })
  }
  for (const resource of resources) {
    if (resource.status === RESOURCE_STATUS.hidden) {
      hiddenKeys.add(`resource:${resource.id}`)
    }
    originalMap.set(`resource:${resource.id}`, {
      name: resource.name,
      note: resource.note,
      modelName: getAppealModelName(resource),
      links: resource.links
    })
    gameMap.set(`resource:${resource.id}`, {
      uniqueId: resource.game.unique_id,
      name: resource.game.name
    })
  }

  const appeals: AdminAppealItem[] = data.map((appeal) => ({
    id: appeal.id,
    contentType: appeal.content_type,
    contentId: appeal.content_id,
    status: appeal.status,
    payload: appeal.payload as AppealPayload,
    original:
      originalMap.get(`${appeal.content_type}:${appeal.content_id}`) ?? null,
    contentHidden: hiddenKeys.has(
      `${appeal.content_type}:${appeal.content_id}`
    ),
    rejectReason: appeal.task.reject_reason,
    game: gameMap.get(`${appeal.content_type}:${appeal.content_id}`) ?? null,
    user: appeal.user,
    created: toKunIsoDate(appeal.created),
    updated: toKunIsoDate(appeal.updated)
  }))

  return { appeals, total }
}
