import { settleOpenTasks } from '~/server/content/derivatives'
import { recordContentChanges } from '~/server/content/changes'
import { pinGameRowsOfComments } from '~/server/db/locks'
import type { KunUpdate } from '~/prisma/builder'
import type { CommentStatus } from '~/constants/contentStatus'
import type { OpenTasksPolicy } from '~/server/content/derivatives'
import type { KunTxContext } from '~/server/db/tx'

// 评论的状态迁移。返回锁下真正发生迁移的行 (连同迁移前的状态): 审计、返回值与后续
// 判断都以它为准, 不以入口打算改的行为准。
// 先钉住 game 行 (状态跨过公开时计数触发器要改它, 见 pinGameRowsOfComments), 再锁评论行,
// 之后才作废任务 (LOCK_PROTOCOL 规则 C、S): 作废的集合才等于实际迁移的集合
export const transitionComments = async (
  ctx: KunTxContext,
  ids: number[],
  options: {
    from: readonly CommentStatus[]
    to: CommentStatus
    // 随状态一起写的字段 (申诉通过时写回申诉的正文)
    data?: Omit<KunUpdate<'game_comment'>, 'status'>
    openTasks: OpenTasksPolicy
  }
) => {
  const { tx } = ctx
  await pinGameRowsOfComments(tx, ids)
  const locked = (await tx.orm.public.game_comment
    .where((comment) => comment.id.in(ids))
    .select('id', 'game_id', 'resource_id', 'status')
    .orderBy((comment) => comment.id.asc())
    .forUpdate()
    .all()) as Array<{
    id: number
    game_id: number
    resource_id: number | null
    status: CommentStatus
  }>
  const moving = locked.filter((row) => options.from.includes(row.status))
  if (!moving.length) {
    return []
  }
  const movingIds = moving.map((row) => row.id)

  // 行已在锁下按 from 过滤过; where 里的 status 是双保险
  await tx.orm.public.game_comment
    .where((comment) => comment.id.in(movingIds))
    .where((comment) => comment.status.in([...options.from]))
    .updateAndCount({ ...options.data, status: options.to })
  await settleOpenTasks(tx, 'comment', movingIds, options.openTasks)

  recordContentChanges(
    ctx,
    moving.map((row) => ({
      kind: 'comment',
      id: row.id,
      gameId: row.game_id,
      resourceId: row.resource_id,
      before: row.status,
      after: options.to
    }))
  )
  return moving.map((row) => ({ id: row.id, from: row.status }))
}
