import 'dotenv/config'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { or } from '@prisma/orm-postgres/orm-client'
import { closePrisma, prisma } from '~/prisma/index'
import { redis } from '~/lib/redis'
import {
  PURCHASE_SECTION_MARKER,
  createPurchaseClaimTable,
  planPurchaseSections
} from '~/migration/purchaseSection/plan'
import { recordKunChanges } from '~/server/cache/publish'
import { containsPattern } from '~/server/db/likePattern'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { enqueueSearchOutbox } from '~/server/search/sync'
import type { PurchasePlan } from '~/migration/purchaseSection/plan'

// 一次性迁移: 把简介里的「支持正版」段搬到条目的 dlsite_code / steam_id / official_link 上, 再删掉
// 这一段。怎么认段、链接归哪一类、与已存的编号怎么对账, 全在 plan.ts; 这里只管读库、逐条执行、
// 写记录文件。默认只预演, 加 --apply 才写库; 可以重复跑 (处理过的条目不再是候选)。
//   pnpm exec esno migration/purchaseSection/migrate.ts
//   pnpm exec esno migration/purchaseSection/migrate.ts --limit=20
//   pnpm exec esno migration/purchaseSection/migrate.ts --apply
//   pnpm exec esno migration/purchaseSection/migrate.ts --apply --out=migration/backup/purchase.json
//
// --limit=N  处理 (预演时是规划) 满 N 个条目就停, 试跑用
// --out      记录文件的位置, 默认 migration/backup/purchase-section-<dry-run|apply>-<时间>.json
//
// 前提: 库已执行 db/migrations/0029 (official_link 列)。
// 产物 (migration/backup/ 不入库):
//   <out>               各类计数, 以及编号不同 / 回填 / 被占用 / 不是网址 / 认不出等逐条明细
//   <out>.backup.jsonl  只在 --apply 时写: 每个条目动手之前追加一行 (改之前的简介全文与三列、被删的
//                       各段、要写的值与这一条的记录), 事务没提交的再追加一行 failed。要把某个条目
//                       恢复原样, 把 before 里的四个值写回去即可 (简介是逐字节的原文)。进程中途死掉
//                       时记录文件来不及写, 已处理的条目从这里找回
//
// 写库之后的两件事都不在本进程里等结果: 搜索文档随事务入出箱, 由 cron 的 drain 写进索引; 详情缓存
// 在提交后失效, 用的是根目录 .env 的 Redis 地址与前缀, 与运行中的进程不一致时失效不到 (等 TTL)
const PAGE_SIZE = 200
const PROGRESS_EVERY = 1000
const BACKUP_DIR = fileURLToPath(new URL('../backup/', import.meta.url))

const { values } = parseArgs({
  options: {
    apply: { type: 'boolean', default: false },
    limit: { type: 'string' },
    out: { type: 'string' }
  }
})
const mode = values.apply ? 'apply' : 'dry-run'
const limit = values.limit === undefined ? undefined : Number(values.limit)
if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) {
  throw new Error(`--limit 要是正整数, 收到的是 ${values.limit}`)
}
const generatedAt = new Date().toISOString()
const outPath = path.resolve(
  values.out ??
    path.join(
      BACKUP_DIR,
      `purchase-section-${mode}-${generatedAt.replace(/[:.]/g, '-')}.json`
    )
)
const journalPath = `${outPath}.backup.jsonl`

type MigratePlan = Extract<PurchasePlan, { kind: 'migrate' }>

interface Candidate {
  id: number
  unique_id: string
  name: string
  introduction: string
  dlsite_code: string | null
  steam_id: number | null
  official_link: string | null
}

const counts = {
  candidates: 0,
  scanned: 0,
  migrated: 0,
  unrecognized: 0,
  errors: 0,
  // 以下按段计: 一个条目可以有不止一段
  same: 0,
  different: 0,
  filled: 0,
  occupied: 0,
  official: 0,
  extra: 0,
  empty: 0,
  invalid: 0
}

// 逐条明细。different / filled / occupied 是要人过目的三类; 其余的是顺带标出来的
const details = {
  different: [] as object[],
  filled: [] as object[],
  occupied: [] as object[],
  invalid: [] as object[],
  extra: [] as object[],
  // 补过协议头才存进 official_link 的
  schemeAdded: [] as object[],
  // 在 DLsite / Steam 上却没认出商品编号、整条存进 official_link 的
  onStoreOfficial: [] as object[],
  shortIntroduction: [] as object[],
  mentionLeft: [] as object[],
  unrecognized: [] as object[],
  errors: [] as object[]
}

const collect = (
  ident: { id: number; uniqueId: string; name: string },
  plan: MigratePlan
) => {
  for (const event of plan.events) {
    counts[event.type]++
    if (event.type === 'official') {
      const { link, saved } = event
      if (saved !== link) {
        details.schemeAdded.push({ ...ident, link, saved })
      }
      if (event.onStore) {
        details.onStoreOfficial.push({ ...ident, store: event.onStore, link })
      }
    } else if (event.type !== 'same' && event.type !== 'empty') {
      const { type, ...detail } = event
      details[type].push({ ...ident, ...detail })
    }
  }
  if (plan.shortIntroduction) {
    details.shortIntroduction.push({
      ...ident,
      introduction: plan.introduction
    })
  }
  if (plan.mentionLeft) {
    details.mentionLeft.push(ident)
  }
}

// 返回 null 即已提交; 字符串是没提交的原因, 这个条目原样留在库里, 重跑时还是候选
const applyPlan = async (row: Candidate, plan: MigratePlan) => {
  // 先落盘、再动库: 反过来的话, 提交之后进程死掉, 被删的原文就没处找了
  appendFileSync(
    journalPath,
    `${JSON.stringify({
      id: row.id,
      uniqueId: row.unique_id,
      removed: plan.removed,
      // 简介存全文: 删段时连同段前的空白一起去掉了, 只凭 removed 拼不回逐字节的原文
      before: {
        introduction: row.introduction,
        dlsiteCode: row.dlsite_code,
        steamId: row.steam_id,
        officialLink: row.official_link
      },
      update: plan.update,
      events: plan.events
    })}\n`
  )

  let failure: string | null
  try {
    const result = await kunTx(
      'migration.purchase-section',
      async (ctx) => {
        const { tx } = ctx
        // FOR UPDATE: 要回填的 dlsite_code / steam_id 是唯一索引列 (LOCK_PROTOCOL 规则 M, 与
        // app/api/edit/update.ts 同一个理由)。之后只写这一行与它的出箱行, 不碰内容行与 user 行
        const current = await tx.orm.public.game
          .where({ id: row.id })
          .select('introduction', 'dlsite_code', 'steam_id', 'official_link')
          .forUpdate()
          .first()
        // 规划是照锁外读到的那一份算的: 其间有人编辑过, 删段的偏移与对账的结论都不作数
        if (
          !current ||
          current.introduction !== row.introduction ||
          current.dlsite_code !== row.dlsite_code ||
          current.steam_id !== row.steam_id ||
          current.official_link !== row.official_link
        ) {
          ctx.fail('预读之后条目被改动或删除, 重跑即可')
        }

        kunExisting(
          await tx.orm.public.game
            .where({ id: row.id })
            // 不写的话 RETURNING 把整行 (连同简介) 再读回来一遍
            .select('id')
            // undefined 的列不动
            .updateFirst({
              introduction: plan.introduction,
              dlsite_code: plan.update.dlsiteCode,
              steam_id: plan.update.steamId,
              official_link: plan.update.officialLink
            })
        )
        await enqueueSearchOutbox(tx, row.id)
        recordKunChanges(ctx, [
          { kind: 'game', gameId: row.id, uniqueId: row.unique_id }
        ])
      },
      {
        // 占用表是开始时读的: 其间编号被别的条目拿走, 由唯一索引在这里拦下
        violations: {
          unique: '要回填的编号在预读之后被别的条目占用, 重跑即可'
        }
      }
    )
    failure = typeof result === 'string' ? result : null
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  }

  if (failure !== null) {
    appendFileSync(
      journalPath,
      `${JSON.stringify({ id: row.id, failed: failure })}\n`
    )
  }
  return failure
}

const writeReport = () => {
  writeFileSync(
    outPath,
    `${JSON.stringify(
      { mode, generatedAt, limit: limit ?? null, counts, ...details },
      null,
      2
    )}\n`
  )
  console.table(counts)
  console.log(`[${mode}] 记录文件: ${outPath}`)
  if (values.apply) {
    console.log(`[${mode}] 逐条备份: ${journalPath}`)
  }
}

const migratePurchaseSections = async () => {
  mkdirSync(path.dirname(outPath), { recursive: true })

  // 全部条目已有的编号: 候选要回填的编号挂在别的条目上时填不进来 (唯一索引)
  const table = createPurchaseClaimTable()
  const holders = await prisma.orm.public.game
    .where((game) =>
      or(game.dlsite_code.isNotNull(), game.steam_id.isNotNull())
    )
    .select('id', 'dlsite_code', 'steam_id')
    .all()
  for (const holder of holders) {
    table.hold(holder.id, {
      dlsiteCode: holder.dlsite_code,
      steamId: holder.steam_id
    })
  }

  // 候选取宽: 提到这个词的都读出来, 认不出的进报告。先定下 id 的名单再分批读正文,
  // 处理过的条目不再命中这个条件, 名单不随处理进度变
  const candidates = await prisma.orm.public.game
    .where((game) =>
      game.introduction.like(containsPattern(PURCHASE_SECTION_MARKER))
    )
    .select('id')
    .orderBy((game) => game.id.asc())
    .all()
  counts.candidates = candidates.length
  console.log(`[${mode}] 候选 ${candidates.length} 条`)

  let stopped = false
  for (
    let offset = 0;
    offset < candidates.length && !stopped;
    offset += PAGE_SIZE
  ) {
    const rows: Candidate[] = await prisma.orm.public.game
      .where((game) =>
        game.id.in(
          candidates.slice(offset, offset + PAGE_SIZE).map((row) => row.id)
        )
      )
      .select(
        'id',
        'unique_id',
        'name',
        'introduction',
        'dlsite_code',
        'steam_id',
        'official_link'
      )
      .orderBy((game) => game.id.asc())
      .all()

    for (const row of rows) {
      counts.scanned++
      if (counts.scanned % PROGRESS_EVERY === 0) {
        console.log(`[${mode}] 已扫描 ${counts.scanned} / ${candidates.length}`)
      }
      const ident = { id: row.id, uniqueId: row.unique_id, name: row.name }
      const plan = planPurchaseSections(
        {
          introduction: row.introduction,
          dlsiteCode: row.dlsite_code,
          steamId: row.steam_id,
          officialLink: row.official_link
        },
        table.claims
      )
      if (plan.kind === 'unrecognized') {
        counts.unrecognized++
        details.unrecognized.push({ ...ident, reason: plan.reason })
        continue
      }

      if (values.apply) {
        const failure = await applyPlan(row, plan)
        if (failure !== null) {
          counts.errors++
          details.errors.push({ ...ident, message: failure })
          console.error(`[failed] id=${row.id} ${failure}`)
          continue
        }
      }
      // 提交了 (预演时当它提交了) 才登记: 没写成的回填不能把后面的条目挡成「被占用」
      table.hold(row.id, plan.update)
      counts.migrated++
      collect(ident, plan)

      if (limit !== undefined && counts.migrated >= limit) {
        stopped = true
        break
      }
    }
  }

  // 名单里的条目在分批读之前被删掉才会对不上
  if (!stopped && counts.scanned !== counts.candidates) {
    console.warn(
      `[${mode}] 候选 ${counts.candidates} 条, 实际读到 ${counts.scanned} 条: 其间有条目被删除`
    )
  }
  if (counts.errors > 0) {
    process.exitCode = 1
  }
}

migratePurchaseSections()
  .catch((error) => {
    console.error(`[${mode}] fatal:`, error)
    process.exitCode = 1
  })
  .finally(async () => {
    // 中途抛错也把已经攒下的记录写出来
    writeReport()
    await closePrisma()
    // lazyConnect 的 redis 一旦被缓存失效触发建连, 不断开进程不退出
    redis.disconnect()
  })
