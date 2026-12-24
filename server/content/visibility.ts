import { and, or } from '@prisma/orm-postgres/orm-client'
import { kunIntArray, kunSql } from '~/prisma/builder'
import { can } from '~/constants/permission'
import { isPendingPhase, statusesOf } from '~/constants/contentStatus'
import { visiblePhases } from '~/utils/content/policy'
import type { KunCondition, KunFields, KunFilter } from '~/prisma/builder'
import type { ContentKind } from '~/constants/contentStatus'
import type { ContentViewer } from '~/utils/content/policy'

// 读侧的可见性谓词: Prisma 的条件与原生 SQL 两种方言都由 utils/content/policy.ts 的
// visiblePhases 生成, 口径只在那里定。只在服务端用 (条件要 Prisma 运行时)

// 评论 / 评价 / 资源三张表都有的两列
type ContentRow = Pick<KunFields<'game_comment'>, 'status' | 'user_id'>

const statusIs = (row: ContentRow, codes: number[]) =>
  codes.length === 1 ? row.status.eq(codes[0]) : row.status.in(codes)

const visibleStatuses = (kind: ContentKind, viewer: ContentViewer | null) => ({
  // 作者以外的人看得到的
  anyone: statusesOf(kind, visiblePhases(viewer, false)),
  // 作者本人才多看到的那几种
  ownerOnly: statusesOf(
    kind,
    visiblePhases(viewer, true).filter(isPendingPhase)
  )
})

// 对 viewer 可见的行。看得到他人待审内容的人只按状态筛; 登录用户还看得到自己的待审内容
export const visibleWhere = (
  kind: ContentKind,
  viewer: ContentViewer | null
): ((row: ContentRow) => KunCondition) => {
  const { anyone, ownerOnly } = visibleStatuses(kind, viewer)
  if (can(viewer, 'content.viewPending') || !viewer || viewer.uid <= 0) {
    return (row) => statusIs(row, anyone)
  }
  return (row) =>
    or(
      statusIs(row, anyone),
      and(statusIs(row, ownerOnly), row.user_id.eq(viewer.uid))
    )
}

// 评论区随所属资源关闭: 评论自身对 viewer 可见, 且不属于任何资源或所属资源对 viewer 可见
// (utils/content/policy.ts 的 isCommentContainerVisible 的 Prisma 方言)
export const commentContainerWhere =
  (viewer: ContentViewer | null): KunFilter<'game_comment'> =>
  (comment) =>
    and(
      visibleWhere('comment', viewer)(comment),
      or(
        comment.resource_id.isNull(),
        comment.resource.some(visibleWhere('resource', viewer))
      )
    )

// 原生 SQL 方言用到的列, 都带着它那条查询里的表别名
const int4 = 'pg/int4@1'
const SQL_ROWS = {
  game_comment: {
    status: kunSql`game_comment.status`.returns(int4),
    userId: kunSql`game_comment.user_id`.returns(int4)
  },
  gc: {
    status: kunSql`gc.status`.returns(int4),
    userId: kunSql`gc.user_id`.returns(int4)
  }
} as const

type SqlColumn = (typeof SQL_ROWS)[keyof typeof SQL_ROWS]['status']

const statusMatchSql = (column: SqlColumn, codes: number[]) =>
  codes.length === 1
    ? kunSql`${column} = ${codes[0]}`.returns('pg/bool@1')
    : kunSql`${column} = ANY(${kunIntArray(codes)})`.returns('pg/bool@1')

// visibleWhere 的原生 SQL 方言, 嵌进手写的递归查询里用
export const visibleSql = (
  kind: ContentKind,
  viewer: ContentViewer | null,
  alias: keyof typeof SQL_ROWS
) => {
  const { anyone, ownerOnly } = visibleStatuses(kind, viewer)
  const { status, userId } = SQL_ROWS[alias]
  if (can(viewer, 'content.viewPending')) {
    return statusMatchSql(status, anyone)
  }
  // 游客也走这一支: uid 0 不匹配任何作者
  return kunSql`(${statusMatchSql(status, anyone)} OR (${statusMatchSql(status, ownerOnly)} AND ${userId} = ${viewer?.uid ?? 0}))`.returns(
    'pg/bool@1'
  )
}
