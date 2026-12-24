import { kunIntArray, kunSql, kunTables } from '~/prisma/builder'
import { cleanupCommentNotifications } from '~/server/game/comment/notifications'
import { deleteOrphanReports } from '~/server/report/pending'
import { purgeContentDerivatives } from '~/server/content/derivatives'
import { recordContentChanges } from '~/server/content/changes'
import { applyContentGuard } from '~/server/content/guard'
import { lockGameRows, pinGameRowsOfComments } from '~/server/db/locks'
import { COMMENT_STATUS } from '~/constants/contentStatus'
import type { CommentStatus } from '~/constants/contentStatus'
import type { ContentGuard, SkippedContent } from '~/server/content/guard'
import type { KunTx } from '~/prisma/index'
import type { KunTxContext } from '~/server/db/tx'

// 评论的物理删除。两段式: plan 只加锁和读取, execute 按固定顺序清理并删除。
// 入口夹在两段之间做自己的事 (认领举报、判定申诉结果), 并把 skipped 映射成自己的文案

export type CommentRemovalGuard = ContentGuard<CommentStatus>

interface CommentRow {
  id: number
  user_id: number
  game_id: number
  resource_id: number | null
  status: CommentStatus
}

export type SkippedComment = SkippedContent<CommentStatus>

export interface CommentRemovalPlan {
  // 锁下通过守卫的根评论
  roots: CommentRow[]
  skipped: SkippedComment[]
  // 根与它们的整棵回复子树, 全部在行锁下读到: parent_id 外键是 ON DELETE CASCADE,
  // 删根会带走这些行
  subtree: Array<Pick<CommentRow, 'id' | 'game_id' | 'resource_id' | 'status'>>
}

// 收集根的整棵回复子树并升序锁住其中每一行。UNION 去重: 同一批里一个根是另一个根的
// 后代时, 子树只算一次。
// 根先锁、子树后锁, 所以加锁顺序不是全局升序: 两个批次的根互为对方子树里的行时
// (一批删 A 与它的孙评论, 另一批删夹在中间的那条) 仍会互等, 由数据库判死锁回滚其一
const lockSubtree = async (tx: KunTx, rootIds: number[]) => {
  const { id, game_id, resource_id, status } = kunTables.game_comment.columns
  return (await tx.query(
    kunSql`
      WITH RECURSIVE subtree AS (
        SELECT id
        FROM game_comment
        WHERE id = ANY(${kunIntArray(rootIds)})
        UNION
        SELECT gc.id
        FROM game_comment gc
        INNER JOIN subtree s ON gc.parent_id = s.id
      )
      SELECT gc.id, gc.game_id, gc.resource_id, gc.status
      FROM game_comment gc
      WHERE gc.id IN (SELECT id FROM subtree)
      ORDER BY gc.id
      FOR UPDATE OF gc`
      .returnsRow({ id, game_id, resource_id, status })
      .build()
  )) as CommentRemovalPlan['subtree']
}

export const planCommentRemoval = async (
  { tx }: KunTxContext,
  rootIds: number[],
  guard?: CommentRemovalGuard
): Promise<CommentRemovalPlan> => {
  // 先钉住这些评论所属的 game 行: 删公开的游戏级评论最后要改它, 而删游戏是拿着 game 行
  // 去级联删评论 (见 pinGameRowsOfComments)。回复与根同属一个游戏, 钉根的就够了
  await pinGameRowsOfComments(tx, rootIds)
  // 升序锁根行: 与审核裁决、编辑的 FOR UPDATE 互斥, 批与批之间不会在根行上反序 (子树在根之后
  // 锁, 见 lockSubtree 的说明与 LOCK_PROTOCOL 的已知逆序 R5)。
  // 守卫在锁下判定, 所以并发的隐藏 / 送审要么已提交 (这里看到新状态), 要么排在本事务之后
  const locked = (await tx.orm.public.game_comment
    .where((comment) => comment.id.in(rootIds))
    .select('id', 'user_id', 'game_id', 'resource_id', 'status')
    .orderBy((comment) => comment.id.asc())
    .forUpdate()
    .all()) as CommentRow[]
  const { passed: roots, skipped } = applyContentGuard(rootIds, locked, guard)
  if (!roots.length) {
    return { roots, skipped, subtree: [] }
  }

  // 回复也要锁住。没锁住的回复下面还能插进新回复 (插入只对父行取 FOR KEY SHARE),
  // 新回复随后被级联带走, 它的审核任务与通知却不在清理集合里。一次查询的快照看不到
  // 等锁期间才提交的新回复, 所以反复「收集并加锁」, 直到一轮下来没有新的行: 此时子树
  // 里每一行都挡着新的子回复, 集合不会再变
  const rootIdList = roots.map((row) => row.id)
  const held = new Set(rootIdList)
  let subtree = await lockSubtree(tx, rootIdList)
  while (subtree.some((row) => !held.has(row.id))) {
    for (const row of subtree) {
      held.add(row.id)
    }
    subtree = await lockSubtree(tx, rootIdList)
  }

  // 公开的游戏级评论被删时, 计数触发器会去改 game 行 (资源评论不计数)。评论行全部
  // 锁完之后再对 game 行取写锁 (LOCK_PROTOCOL 规则 P)
  await lockGameRows(tx, [
    ...new Set(
      subtree
        .filter(
          (row) =>
            row.status === COMMENT_STATUS.public && row.resource_id === null
        )
        .map((row) => row.game_id)
    )
  ])

  return { roots, skipped, subtree }
}

// orphanReports: 评论举报的外键是 ON DELETE SET NULL, 删除后目标为空且仍未处理的举报
// 即孤儿, 须在删除之后清理 (锁序「内容行 → 举报行」, 见 server/report/pending.ts)。
// 'caller' 只给举报处理用: 它要先把本次收集到的举报转为历史, 再清剩下的孤儿
export const executeCommentRemoval = async (
  ctx: KunTxContext,
  plan: CommentRemovalPlan,
  options: { orphanReports: 'inline' | 'caller' }
) => {
  const deletedIds = plan.subtree.map((row) => row.id)
  // 没有任何根通过守卫: 不清理、不删除。内容保留时它的通知、任务、申诉都要留着
  if (!plan.roots.length) {
    return { deletedIds }
  }
  const { tx } = ctx

  // 行删除后深链即成死链, 通知须在删除前按 link 清理
  await cleanupCommentNotifications(tx, deletedIds)
  await tx.orm.public.game_comment
    .where((comment) => comment.id.in(plan.roots.map((row) => row.id)))
    .deleteAndCount()
  await purgeContentDerivatives(tx, { comment: deletedIds })
  if (options.orphanReports === 'inline') {
    await deleteOrphanReports('comment', tx)
  }

  // 根与回复的状态都是行锁下读到的, 就是删除瞬间的状态
  recordContentChanges(
    ctx,
    plan.subtree.map((row) => ({
      kind: 'comment',
      id: row.id,
      gameId: row.game_id,
      resourceId: row.resource_id,
      before: row.status,
      after: null
    }))
  )
  return { deletedIds }
}
