import { kunSql } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunCount } from '~/server/db/rows'
import type { KunTx } from '~/prisma/index'
import type {
  AdminUserDeletionCollateral,
  AdminUserDeletionRemaining
} from '~/types/api/admin'
import type { PurgedUserReference } from './userReferences'

// 归为 purge 的引用各自还有多少行指向某个用户: 删号的只读一侧。清除途中报告「还剩」、收尾在
// user 行锁下复核、删除之前给管理员确认, 用的都是这一份。把一条引用归为 purge 却不在这里写
// 计数, typecheck 报错。
// 这个文件不导入任何删除服务 (它们在 purgers.ts): 管理审计的对账按路由文件的导入闭包算
// (app/api/__tests__/routeManifest.test.ts), 只读的预览入口的闭包里不该有写入
export type PurgeCountDb = Pick<KunTx, 'orm'>

const ACCOUNT_PURGE_COUNTS: Record<
  PurgedUserReference,
  (db: PurgeCountDb, uid: number) => Promise<number>
> = {
  'game.user_id': (db, uid) =>
    kunCount(db.orm.public.game.where({ user_id: uid })),
  'game_resource.user_id': (db, uid) =>
    kunCount(db.orm.public.game_resource.where({ user_id: uid })),
  'game_comment.user_id': (db, uid) =>
    kunCount(db.orm.public.game_comment.where({ user_id: uid })),
  'game_rating.user_id': (db, uid) =>
    kunCount(db.orm.public.game_rating.where({ user_id: uid }))
}

// 各类还剩的行数, 为 0 的类不出现。收尾时传事务客户端, 在 user 行锁下调用
export const countRemaining = async (db: PurgeCountDb, uid: number) => {
  const remaining: AdminUserDeletionRemaining = {}
  for (const ref of Object.keys(
    ACCOUNT_PURGE_COUNTS
  ) as PurgedUserReference[]) {
    const count = await ACCOUNT_PURGE_COUNTS[ref](db, uid)
    if (count > 0) {
      remaining[ref] = count
    }
  }
  return remaining
}

// 删号会连带删掉多少别人的内容, 只给删除之前的确认用 (收尾的复核不看它): 别人挂在他建档的游戏下
// 的资源、评论、评价与收藏, 别人在他的资源下面的评论, 以及别人对他评论的回复 (整棵子树: 评论的
// resource_id 与 parent_id 外键都是 ON DELETE CASCADE)。一条语句、一份快照; 评论的三个来源互有
// 重叠, UNION 去重之后每一行只数一次
const countCollateral = async (uid: number) => {
  const [collateral] = await prisma.query(
    kunSql`
    WITH RECURSIVE owned_game AS (
      SELECT id FROM game WHERE user_id = ${uid}
    ),
    doomed_resource AS (
      SELECT id, user_id FROM game_resource WHERE user_id = ${uid}
      UNION
      SELECT id, user_id FROM game_resource
      WHERE game_id IN (SELECT id FROM owned_game)
    ),
    doomed_comment AS (
      (
        SELECT id, user_id FROM game_comment WHERE user_id = ${uid}
        UNION
        SELECT id, user_id FROM game_comment
        WHERE game_id IN (SELECT id FROM owned_game)
        UNION
        SELECT id, user_id FROM game_comment
        WHERE resource_id IN (SELECT id FROM doomed_resource)
      )
      UNION
      SELECT gc.id, gc.user_id
      FROM game_comment gc
      INNER JOIN doomed_comment d ON gc.parent_id = d.id
    )
    SELECT
      (
        SELECT count(*) FROM doomed_resource WHERE user_id <> ${uid}
      )::int AS resource,
      (
        SELECT count(*) FROM doomed_comment WHERE user_id <> ${uid}
      )::int AS comment,
      (
        SELECT count(*) FROM game_rating
        WHERE game_id IN (SELECT id FROM owned_game) AND user_id <> ${uid}
      )::int AS rating,
      (
        SELECT count(*)
        FROM user_game_favorite_folder_relation fr
        INNER JOIN user_game_favorite_folder f ON f.id = fr.folder_id
        WHERE fr.game_id IN (SELECT id FROM owned_game)
          AND f.user_id <> ${uid}
      )::int AS favorite`
      .returnsRow({
        resource: 'pg/int4@1',
        comment: 'pg/int4@1',
        rating: 'pg/int4@1',
        favorite: 'pg/int4@1'
      } satisfies Record<keyof AdminUserDeletionCollateral, 'pg/int4@1'>)
      .build()
  )
  return collateral
}

// 删除之前给管理员确认用 (P06-01)。remaining: 该用户名下每一类要先清除的内容现在各有多少行;
// collateral: 会被连带删掉的别人的内容。只读: 不封禁、不留痕
export const previewAccountDeletion = async (targetUid: number) => {
  const user = await prisma.orm.public.user
    .where({ id: targetUid })
    .select('id')
    .first()
  if (!user) {
    return '未找到用户'
  }
  return {
    remaining: await countRemaining(prisma, targetUid),
    collateral: await countCollateral(targetUid)
  }
}
