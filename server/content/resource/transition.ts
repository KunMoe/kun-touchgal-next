import { recalcGameType } from '~/server/game/resource/_helper'
import { recordKunChanges } from '~/server/cache/publish'
import {
  enqueueSearchOutboxBatch,
  kickSearchOutboxDrain
} from '~/server/search/sync'
import { settleOpenTasks } from '~/server/content/derivatives'
import { recordContentChanges } from '~/server/content/changes'
import { lockGameRows } from '~/server/db/locks'
import type { KunUpdate } from '~/prisma/builder'
import type { ResourceStatus } from '~/constants/contentStatus'
import type { OpenTasksPolicy } from '~/server/content/derivatives'
import type { KunTxContext } from '~/server/db/tx'

// 资源的状态迁移。返回锁下真正发生迁移的行 (连同迁移前的状态)。
// 先锁资源行、再锁 game 行 (LOCK_PROTOCOL 规则 C、P); 审核任务在资源行的锁下写 (规则 S)
export const transitionResources = async (
  ctx: KunTxContext,
  ids: number[],
  options: {
    from: readonly ResourceStatus[]
    to: ResourceStatus
    // 随状态一起写的字段 (申诉通过时写回申诉的名称与备注)
    data?: Omit<KunUpdate<'game_resource'>, 'status'>
    openTasks: OpenTasksPolicy
  }
) => {
  const { tx } = ctx
  const locked = (await tx.orm.public.game_resource
    .where((resource) => resource.id.in(ids))
    .select('id', 'user_id', 'game_id', 'status', 'section')
    .orderBy((resource) => resource.id.asc())
    .forUpdate()
    .all()) as Array<{
    id: number
    user_id: number
    game_id: number
    status: ResourceStatus
    section: string
  }>
  const moving = locked.filter((row) => options.from.includes(row.status))
  if (!moving.length) {
    return []
  }
  const movingIds = moving.map((row) => row.id)
  // 去重升序: game 行锁按这个顺序获取, 两个批次不论资源行怎么交错都不会互等;
  // 之后 recalcGameType 再锁同一行只是重入
  const gameIds = [...new Set(moving.map((row) => row.game_id))].sort(
    (a, b) => a - b
  )
  await lockGameRows(tx, gameIds)

  // 行已在锁下按 from 过滤过; where 里的 status 是双保险
  await tx.orm.public.game_resource
    .where((resource) => resource.id.in(movingIds))
    .where((resource) => resource.status.in([...options.from]))
    .updateAndCount({ ...options.data, status: options.to })
  await settleOpenTasks(tx, 'resource', movingIds, options.openTasks)

  // 可见集变了, 游戏的 type / language / platform 聚合要重算
  for (const gameId of gameIds) {
    const uniqueId = await recalcGameType(gameId, tx)
    recordKunChanges(ctx, [{ kind: 'game', gameId, uniqueId }])
  }
  // 搜索在事务内入箱, 与游戏变更原子提交; 提交后只需踢一次消费
  await enqueueSearchOutboxBatch(tx, gameIds)
  ctx.afterCommit('searchOutboxKick', () => kickSearchOutboxDrain())

  recordContentChanges(
    ctx,
    moving.map((row) => ({
      kind: 'resource',
      id: row.id,
      gameId: row.game_id,
      ownerId: row.user_id,
      before: { status: row.status, section: row.section },
      after: { status: options.to, section: row.section }
    }))
  )
  return moving.map((row) => ({ id: row.id, from: row.status }))
}
