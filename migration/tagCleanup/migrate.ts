import 'dotenv/config'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { closePrisma, prisma } from '~/prisma/index'
import { kunIntArray, kunSql, kunTables } from '~/prisma/builder'
import { lowQualityTags } from '~/lib/bgmDirtyTag'
import { redis } from '~/lib/redis'
import { planTagCleanup } from '~/migration/tagCleanup/plan'
import { invalidateUserSessions } from '~/server/auth/sessionCache'
import { recordKunChanges } from '~/server/cache/publish'
import { kunList } from '~/server/db/lists'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { enqueueSearchOutboxBatch } from '~/server/search/sync'
import { invalidateTagListCache } from '~/server/tag/cache'
import { normalizeAliasList } from '~/utils/term/normalize'
import type { TagRow } from '~/migration/tagCleanup/plan'
import type { KunTxContext } from '~/server/db/tx'

// 一次性标签清理 (PROD-6): 早期批量导入时没有过滤的黑名单标签 (lib/bgmDirtyTag.ts), 删掉它们与
// 作品的关系; 只差大小写或全半角的标签, 并到作品数多的一条。哪些算、哪些不动全在 plan.ts, 这里
// 只管读库、逐条执行、写记录文件。默认只预演, 加 --apply 才写库; 可以重复跑 (处理过的不再命中)。
//   pnpm exec esno migration/tagCleanup/migrate.ts
//   pnpm exec esno migration/tagCleanup/migrate.ts --apply --limit=3
//   pnpm exec esno migration/tagCleanup/migrate.ts --apply
//
// --limit=N  处理满 N 个标签就停 (先删关系、后合并), 试跑用
// --out      记录文件的位置, 默认 migration/backup/tag-cleanup-<dry-run|apply>-<时间>.json
//
// 前提: 外部来源的导入已经认别名的版本在线 (app/api/edit/processExternalData.ts), 否则并掉的写法
// 下次抓取又会各建一条。
//
// 黑名单标签只删关系、不删标签行: 屏蔽了它的用户的设置原样留着 (VNDB 的导入不过滤黑名单, 同名
// 标签可能再挂上作品), 要恢复时也只需把关系插回去。合并掉的标签删除, 它的写法记进留下那条的别名,
// 屏蔽了它的用户改成屏蔽留下的那条。
//
// 产物 (migration/backup/ 不入库):
//   <out>               两份清单、没动的近似写法、失败明细与收尾核对
//   <out>.backup.jsonl  只在 --apply 时写: 每个标签动手之前追加一行 (标签整行、它的全部关系; 合并的
//                       再加上留下那条的别名与受影响用户原来的屏蔽列表), 事务没提交的再追加一行
//                       failed。遇到锁冲突重放时同一个标签会有两行, 以后一行为准
//
// count 列由触发器维护。搜索文档随事务入出箱, 由 cron 的 drain 写进索引; 详情、标签列表与会话缓存
// 在提交后失效, 用的是根目录 .env 的 Redis 地址与前缀, 与运行中的进程不一致时失效不到 (等 TTL)
const TX_OPTIONS = { timeout: 60_000, retry: 2 }
const BACKUP_DIR = fileURLToPath(new URL('../backup/', import.meta.url))

const { values } = parseArgs({
  options: {
    apply: { type: 'boolean', default: false },
    limit: { type: 'string' },
    out: { type: 'string' }
  }
})
const mode = values.apply ? 'apply' : 'dry-run'
const limit = values.limit === undefined ? Infinity : Number(values.limit)
if (limit !== Infinity && !(Number.isInteger(limit) && limit > 0)) {
  throw new Error(`--limit 要是正整数, 收到的是 ${values.limit}`)
}
const generatedAt = new Date().toISOString()
const outPath = path.resolve(
  values.out ??
    path.join(
      BACKUP_DIR,
      `tag-cleanup-${mode}-${generatedAt.replace(/[:.]/g, '-')}.json`
    )
)
const journalPath = `${outPath}.backup.jsonl`
const journal = (entry: object) =>
  appendFileSync(journalPath, `${JSON.stringify(entry)}\n`)

const STALE = '预读之后标签被改名或删除, 重跑即可'

const readTags = async (): Promise<TagRow[]> => {
  const tags = await prisma.orm.public.game_tag.select('id', 'name').all()
  const games = await prisma.query(
    kunSql`SELECT tag_id, COUNT(*)::int AS total FROM game_tag_relation GROUP BY tag_id`
      .returnsRow({
        tag_id: kunTables.game_tag_relation.columns.tag_id,
        total: 'pg/int4@1'
      })
      .build()
  )
  const blockers = await prisma.query(
    kunSql`
      SELECT blocked.tag_id, COUNT(*)::int AS total
      FROM "user", unnest("blocked_tag_ids") AS blocked(tag_id)
      WHERE cardinality("blocked_tag_ids") > 0
      GROUP BY blocked.tag_id`
      .returnsRow({
        tag_id: kunTables.game_tag_relation.columns.tag_id,
        total: 'pg/int4@1'
      })
      .build()
  )
  const gamesOf = new Map(games.map((row) => [row.tag_id, row.total]))
  const blockersOf = new Map(blockers.map((row) => [row.tag_id, row.total]))
  return tags.map(({ id, name }) => ({
    id,
    name,
    games: gamesOf.get(id) ?? 0,
    blockers: blockersOf.get(id) ?? 0
  }))
}

// 锁住要动的标签 (FOR UPDATE, 按 id 升序): 挡住并发绑标签与屏蔽标签, 之后读到的关系与屏蔽名单
// 就是全部。先标签、后 user 行, 与 deleteTag 同向 (LOCK_PROTOCOL 规则 U)
const lockTags = async (ctx: KunTxContext, expected: readonly TagRow[]) => {
  const rows = await ctx.tx.orm.public.game_tag
    .where((tag) => tag.id.in(expected.map((tag) => tag.id)))
    .orderBy((tag) => tag.id.asc())
    .forUpdate()
    .all()
  const byId = new Map(rows.map((row) => [row.id, row]))
  return expected.map((tag) => {
    const row = byId.get(tag.id)
    return row?.name === tag.name ? row : ctx.fail(STALE)
  })
}

const readRelations = (ctx: KunTxContext, tagId: number) =>
  ctx.tx.orm.public.game_tag_relation
    .where({ tag_id: tagId })
    .select('game_id', 'created')
    .orderBy((link) => link.game_id.asc())
    .all()

// 作品的标签变了: 重建搜索文档, 详情缓存与标签列表在提交后失效
const publishTagChange = async (ctx: KunTxContext, gameIds: number[]) => {
  await enqueueSearchOutboxBatch(ctx.tx, gameIds)
  recordKunChanges(ctx, [{ kind: 'taxonomyDeleted', taxonomy: 'tag', gameIds }])
  ctx.afterCommit('tagList', () => invalidateTagListCache())
}

const removeRelations = (target: TagRow) =>
  kunTx(
    'migration.tag-cleanup.dirty',
    async (ctx) => {
      const [tag] = await lockTags(ctx, [target])
      const relations = await readRelations(ctx, target.id)
      journal({ type: 'dirty', tag, relations })
      await ctx.tx.orm.public.game_tag_relation
        .where({ tag_id: target.id })
        .deleteAndCount()
      await publishTagChange(
        ctx,
        relations.map((link) => link.game_id)
      )
    },
    TX_OPTIONS
  )

const mergeTag = (keep: TagRow, drop: TagRow) =>
  kunTx(
    'migration.tag-cleanup.merge',
    async (ctx) => {
      const { tx } = ctx
      const [keepRow, dropRow] = await lockTags(ctx, [keep, drop])
      const relations = await readRelations(ctx, drop.id)
      const keepGameIds = new Set(
        (await readRelations(ctx, keep.id)).map((link) => link.game_id)
      )
      const gameIds = relations.map((link) => link.game_id)
      const sharedGameIds = gameIds.filter((id) => keepGameIds.has(id))

      // 条件照抄部分 GIN 索引 user_blocked_tag_ids_gin_idx 的谓词, 才用得上它
      const blockers = await tx.query(
        kunSql`
          SELECT id
          FROM "user"
          WHERE cardinality("blocked_tag_ids") > 0
            AND "blocked_tag_ids" && ${kunIntArray([drop.id])}`
          .returnsRow({ id: kunTables.user.columns.id })
          .build()
      )
      const userIds = blockers.map((user) => user.id)
      const users = await tx.orm.public.user
        .where((user) => user.id.in(userIds))
        .select('id', 'blocked_tag_ids')
        .orderBy((user) => user.id.asc())
        .forNoKeyUpdate()
        .all()

      const alias = normalizeAliasList([
        ...kunList(keepRow.alias),
        dropRow.name,
        ...kunList(dropRow.alias)
      ])
      journal({
        type: 'merge',
        keep: keepRow,
        tag: dropRow,
        relations,
        sharedGameIds,
        users,
        alias
      })

      // 改指而不是删了重插: 关系的 created 留着。两条都挂着的作品不改, 随标签删除时级联
      await tx.orm.public.game_tag_relation
        .where({ tag_id: drop.id })
        .where((link) => link.game_id.notIn(sharedGameIds))
        .updateAndCount({ tag_id: keep.id })
      // 两条都屏蔽了的只留一个, 否则原位换成留下的那条。在删标签之前做: 删除的触发器会把它的
      // id 从屏蔽列表里去掉
      await tx.execute(
        kunSql`
          UPDATE "user"
          SET "blocked_tag_ids" = CASE
            WHEN "blocked_tag_ids" && ${kunIntArray([keep.id])}
              THEN array_remove("blocked_tag_ids", ${drop.id})
            ELSE array_replace("blocked_tag_ids", ${drop.id}, ${keep.id})
          END
          WHERE id = ANY(${kunIntArray(userIds)})`
          .affectedCount()
          .build()
      )
      kunExisting(
        await tx.orm.public.game_tag
          .where({ id: keep.id })
          .select('id')
          .updateFirst({
            alias,
            introduction: keepRow.introduction || dropRow.introduction
          })
      )
      kunExisting(
        await tx.orm.public.game_tag
          .where({ id: drop.id })
          .select('id')
          .deleteFirst()
      )

      await publishTagChange(ctx, gameIds)
      ctx.afterCommit('userSessions', () => invalidateUserSessions(userIds))
    },
    TX_OPTIONS
  )

// count 列与关系行数对不上的标签数; 触发器维护着它, 应当是 0
const countDrift = async () => {
  const [row] = await prisma.query(
    kunSql`
      SELECT COUNT(*)::int AS total
      FROM game_tag t
      LEFT JOIN (
        SELECT tag_id, COUNT(*)::int AS total FROM game_tag_relation GROUP BY tag_id
      ) r ON r.tag_id = t.id
      WHERE t.count <> COALESCE(r.total, 0)`
      .returnsRow({ total: 'pg/int4@1' })
      .build()
  )
  return row.total
}

const label = (tag: TagRow) => `${tag.name} (${tag.games})`
const sumGames = (tags: readonly TagRow[]) =>
  tags.reduce((sum, tag) => sum + tag.games, 0)

const cleanupTags = async () => {
  mkdirSync(path.dirname(outPath), { recursive: true })
  const dirtyNames = new Set(lowQualityTags)
  const plan = planTagCleanup(await readTags(), dirtyNames)
  const dropped = plan.merges.flatMap((merge) => merge.drop)

  console.log(
    `[${mode}] 黑名单标签 ${plan.dirty.length} 个, 关系 ${sumGames(plan.dirty)} 条:`
  )
  console.log(plan.dirty.map(label).join('、'))
  console.log(
    `[${mode}] 合并 ${plan.merges.length} 组, 并掉 ${dropped.length} 个标签, 关系 ${sumGames(dropped)} 条:`
  )
  for (const { keep, drop } of plan.merges) {
    console.log(`  ${drop.map(label).join('、')} → ${label(keep)}`)
  }
  for (const { tags } of plan.separate) {
    console.log(`  不合并 (含义不同): ${tags.map(label).join('、')}`)
  }
  if (plan.nearDirty.length) {
    console.log(
      `[${mode}] 与黑名单只差写法、没有处理: ${plan.nearDirty.map(label).join('、')}`
    )
  }

  const errors: { id: number; name: string; message: string }[] = []
  let applied = 0
  const run = async (tag: TagRow, task: () => Promise<unknown>) => {
    if (applied >= limit) {
      return
    }
    applied++
    let failure: string | null
    try {
      const result = await task()
      failure = typeof result === 'string' ? result : null
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
    }
    if (failure !== null) {
      journal({ id: tag.id, failed: failure })
      errors.push({ id: tag.id, name: tag.name, message: failure })
      console.error(`[failed] ${tag.name} (id=${tag.id}) ${failure}`)
    }
  }

  if (values.apply) {
    for (const tag of plan.dirty) {
      await run(tag, () => removeRelations(tag))
    }
    for (const { keep, drop } of plan.merges) {
      for (const tag of drop) {
        await run(tag, () => mergeTag(keep, tag))
      }
    }
  }

  // 收尾核对: 重新读库再规划一遍。全部执行完之后前两项应当是 0
  const rest = values.apply
    ? planTagCleanup(await readTags(), dirtyNames)
    : plan
  const remaining = {
    dirtyTags: rest.dirty.length,
    mergeGroups: rest.merges.length,
    countDrift: await countDrift()
  }
  writeFileSync(
    outPath,
    `${JSON.stringify({ mode, generatedAt, applied, remaining, errors, ...plan }, null, 2)}\n`
  )
  console.log(
    `[${mode}] ${values.apply ? '执行后剩余' : '待处理'}: 黑名单标签 ${remaining.dirtyTags} 个, 待合并 ${remaining.mergeGroups} 组; 作品数对不上的标签 ${remaining.countDrift} 个`
  )
  console.log(`[${mode}] 记录文件: ${outPath}`)
  if (values.apply) {
    console.log(`[${mode}] 逐条备份: ${journalPath}`)
  }
  if (errors.length) {
    process.exitCode = 1
  }
}

cleanupTags()
  .catch((error) => {
    console.error(`[${mode}] fatal:`, error)
    process.exitCode = 1
  })
  .finally(async () => {
    await closePrisma()
    // lazyConnect 的 redis 一旦被缓存失效触发建连, 不断开进程不退出
    redis.disconnect()
  })
