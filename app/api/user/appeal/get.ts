import * as z from 'zod'
import { and, not, or } from '@prisma/orm-postgres/orm-client'
import { kunRequired, kunSql } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { getUserAppealSchema } from '~/validations/appeal'
import { APPEAL_CONTENT_TYPE } from '~/constants/appeal'
import {
  APPEAL_LINK_SELECT,
  getAppealModelName
} from '~/server/moderation/appeal'
import type { KunFilter } from '~/prisma/builder'
import type {
  AppealPayload,
  UserAppealItem,
  UserAppealState
} from '~/types/api/appeal'
import {
  COMMENT_STATUS,
  RATING_STATUS,
  RESOURCE_STATUS
} from '~/constants/contentStatus'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'

interface ContentInfo {
  hidden: boolean
  gameName: string
  original: AppealPayload
}

// 被拒的任务里可以申诉的: 尚未申诉 + 内容仍处于被隐藏的状态 + 是该内容最新的一条被拒任务, 须与下方
// 逐条推导 state 的规则保持一致。内容经 content_type + content_id 多态引用, 没有外键, 关系过滤
// 表达不了后两条, 用原生 SQL 片段写, 与其余条件一起进同一个 where
const isAppealable: KunFilter<'moderation_task'> = (task) =>
  and(
    task.appeal.none(),
    kunSql`
      CASE ${task.content_type}
        WHEN 'comment' THEN EXISTS (
          SELECT 1 FROM game_comment c
          WHERE c.id = ${task.content_id}
            AND c.status = ${COMMENT_STATUS.hidden}
        )
        WHEN 'rating' THEN EXISTS (
          SELECT 1 FROM game_rating r
          WHERE r.id = ${task.content_id}
            AND r.status = ${RATING_STATUS.hidden}
        )
        WHEN 'resource' THEN EXISTS (
          SELECT 1 FROM game_resource r
          WHERE r.id = ${task.content_id}
            AND r.status = ${RESOURCE_STATUS.hidden}
        )
        ELSE false
      END`.returns('pg/bool@1'),
    kunSql`
      NOT EXISTS (
        SELECT 1 FROM moderation_task newer
        WHERE newer.content_type = ${task.content_type}
          AND newer.content_id = ${task.content_id}
          AND newer.status = 'rejected'
          AND newer.dry_run = false
          AND newer.id > ${task.id}
      )`.returns('pg/bool@1')
  )

const inAppealState =
  (
    state: z.infer<typeof getUserAppealSchema>['state']
  ): KunFilter<'moderation_task'> =>
  (task) => {
    if (state === 'all') {
      return and()
    }
    if (state === 'appealable') {
      return isAppealable(task)
    }
    if (state === 'unavailable') {
      return and(task.appeal.none(), not(isAppealable(task)))
    }
    return task.appeal.some({ status: state })
  }

// 以被拒的审核任务驱动列表, 申诉处理后仍可作为历史记录展示
export const getUserAppeals = async (
  uid: number,
  input: z.infer<typeof getUserAppealSchema>
) => {
  const { state } = input

  const matched = prisma.orm.public.moderation_task
    .where({ user_id: uid, status: 'rejected', dry_run: false })
    .where((task) =>
      and(
        task.content_type.in([...APPEAL_CONTENT_TYPE]),
        task.content_id.isNotNull()
      )
    )
    .where(inAppealState(state))

  const [tasks, total] = await Promise.all([
    matched
      .include('appeal')
      .with(kunPageSlice(input, [{ created: 'desc' }, { id: 'desc' }]))
      .all(),
    kunCount(matched)
  ])

  const idsOf = (type: string) =>
    tasks
      .filter((task) => task.content_type === type)
      .map((task) => task.content_id ?? 0)

  const [comments, ratings, resources, latestTasks] = await Promise.all([
    prisma.orm.public.game_comment
      .where((comment) => comment.id.in(idsOf('comment')))
      .select('id', 'content', 'status')
      .include('game', (game) => kunRequired(game.select('name')))
      .all(),
    prisma.orm.public.game_rating
      .where((rating) => rating.id.in(idsOf('rating')))
      .select('id', 'short_summary', 'status')
      .include('game', (game) => kunRequired(game.select('name')))
      .all(),
    prisma.orm.public.game_resource
      .where((resource) => resource.id.in(idsOf('resource')))
      .select('id', 'name', 'note', 'type', 'model_name', 'status')
      .include('links', APPEAL_LINK_SELECT)
      .include('game', (game) => kunRequired(game.select('name')))
      .all(),
    // 同一内容可能存在多条被拒任务 (如管理员恢复后再次被拒),
    // 仅最新一条可申诉, 旧任务标记为已失效
    prisma.orm.public.moderation_task
      .where({ status: 'rejected', dry_run: false })
      .where((task) =>
        or(
          ...APPEAL_CONTENT_TYPE.map((type) =>
            and(task.content_type.eq(type), task.content_id.in(idsOf(type)))
          )
        )
      )
      .groupBy('content_type', 'content_id')
      .aggregate((aggregate) => ({ latestId: aggregate.max('id') }))
  ])

  const contentMap = new Map<string, ContentInfo>()
  for (const comment of comments) {
    contentMap.set(`comment:${comment.id}`, {
      hidden: comment.status === COMMENT_STATUS.hidden,
      gameName: comment.game.name,
      original: { text: comment.content }
    })
  }
  for (const rating of ratings) {
    contentMap.set(`rating:${rating.id}`, {
      hidden: rating.status === RATING_STATUS.hidden,
      gameName: rating.game.name,
      original: { text: rating.short_summary }
    })
  }
  for (const resource of resources) {
    contentMap.set(`resource:${resource.id}`, {
      hidden: resource.status === RESOURCE_STATUS.hidden,
      gameName: resource.game.name,
      original: {
        name: resource.name,
        note: resource.note,
        modelName: getAppealModelName(resource),
        links: resource.links
      }
    })
  }

  const latestTaskIds = new Set(latestTasks.map((group) => group.latestId))

  const appeals: UserAppealItem[] = tasks.map((task) => {
    const content = contentMap.get(`${task.content_type}:${task.content_id}`)

    let state: UserAppealState
    if (task.appeal) {
      state = task.appeal.status as UserAppealState
    } else if (content?.hidden && latestTaskIds.has(task.id)) {
      state = 'appealable'
    } else {
      state = 'unavailable'
    }

    return {
      taskId: task.id,
      contentType: task.content_type,
      contentId: task.content_id ?? 0,
      rejectCode: task.reject_code,
      rejectedAt: toKunIsoDateOrNull(task.reviewed),
      gameName: content?.gameName ?? null,
      original: content?.original ?? null,
      state,
      appeal: task.appeal
        ? {
            id: task.appeal.id,
            status: task.appeal.status,
            payload: task.appeal.payload as AppealPayload,
            updated: toKunIsoDate(task.appeal.updated)
          }
        : null
    }
  })

  return { appeals, total }
}
