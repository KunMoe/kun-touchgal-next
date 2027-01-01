import 'dotenv/config'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { or } from '@prisma/orm-postgres/orm-client'
import { closePrisma, prisma } from '~/prisma/index'
import { redis } from '~/lib/redis'
import {
  INTRO_SECTION_MARKERS,
  planIntroSections
} from '~/migration/introSections/plan'
import { recordKunChanges } from '~/server/cache/publish'
import { lockGameRows } from '~/server/db/locks'
import { containsPattern } from '~/server/db/likePattern'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { enqueueSearchOutbox } from '~/server/search/sync'
import type { IntroSectionsPlan } from '~/migration/introSections/plan'

// 一次性迁移: 把简介里手工分出来的「游戏介绍 / 游戏截图 / PV鉴赏」三段拆开 —— 开头的「游戏介绍」标题
// 删掉, 截图段的图片变成 game_screenshot 的行, PV 段的视频地址进 game.pv_link, 两段从简介里删掉。
// 怎么认段、认不出时怎么办, 全在 plan.ts; 这里只管读库、逐条执行、写记录文件。默认只预演,
// 加 --apply 才写库; 可以重复跑 (拆过的条目再规划一遍是「不用动」)。
//   pnpm exec esno migration/introSections/migrate.ts
//   pnpm exec esno migration/introSections/migrate.ts --limit=20
//   pnpm exec esno migration/introSections/migrate.ts --apply
//   pnpm exec esno migration/introSections/migrate.ts --apply --out=migration/backup/intro.json
//
// --limit=N  处理 (预演时是规划) 满 N 个条目就停, 试跑用
// --out      记录文件的位置, 默认 migration/backup/intro-sections-<dry-run|apply>-<时间>.json
//
// 前提: 库已执行 db/migrations/0040 (game_screenshot 表与 pv_link 列), 新构建已经上线 (旧构建不读
// 这张表与这一列, 先跑脚本的话旧页面上截图与 PV 就没了)。
// 产物 (migration/backup/ 不入库):
//   <out>               各类计数, 以及认不出 / PV 没保存 / 拆完简介过短等逐条明细
//   <out>.backup.jsonl  只在 --apply 时写: 每个条目动手之前追加一行 (改之前的简介全文与 pv_link、被删的
//                       各段、要建的截图行与要写的 pv_link), 事务没提交的再追加一行 failed。要把某个
//                       条目恢复原样, 把 before 里的两个值写回去, 再删掉 screenshots 里那几个地址的
//                       截图行 (简介是逐字节的原文)。进程中途死掉时记录文件来不及写, 已处理的条目从
//                       这里找回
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
      `intro-sections-${mode}-${generatedAt.replace(/[:.]/g, '-')}.json`
    )
)
const journalPath = `${outPath}.backup.jsonl`

type MigratePlan = Extract<IntroSectionsPlan, { kind: 'migrate' }>

interface Candidate {
  id: number
  unique_id: string
  name: string
  introduction: string
  pv_link: string | null
}

const counts = {
  candidates: 0,
  scanned: 0,
  migrated: 0,
  untouched: 0,
  unrecognized: 0,
  errors: 0,
  // 建出来的截图行
  screenshotRows: 0,
  // 以下按段计: 一个条目可以有不止一段
  screenshots: 0,
  noScreenshots: 0,
  pv: 0,
  pvKept: 0,
  pvEmpty: 0,
  pvInvalid: 0
}

// 逐条明细, 都是要人过目的
const details = {
  pvKept: [] as object[],
  pvInvalid: [] as object[],
  shortIntroduction: [] as object[],
  headingLeft: [] as object[],
  unrecognized: [] as object[],
  errors: [] as object[]
}

const collect = (
  ident: { id: number; uniqueId: string; name: string },
  plan: MigratePlan
) => {
  counts.screenshotRows += plan.screenshots.length
  for (const event of plan.events) {
    counts[event.type]++
    if (event.type === 'pvKept' || event.type === 'pvInvalid') {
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
  if (plan.headingLeft) {
    details.headingLeft.push(ident)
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
      // 简介存全文: 删段时连同首尾的空白一起去掉了, 只凭 removed 拼不回逐字节的原文
      before: { introduction: row.introduction, pvLink: row.pv_link },
      screenshots: plan.screenshots,
      pvLink: plan.pvLink ?? null,
      events: plan.events
    })}\n`
  )

  let failure: string | null
  try {
    const result = await kunTx('migration.intro-sections', async (ctx) => {
      const { tx } = ctx
      // 只取这一把 game 行锁 (LOCK_PROTOCOL 规则 M 的 lockGameRows): 之后只写这一行的非键列、
      // 它的截图行与出箱行, 不碰内容行与 user 行。先锁后读, 读到的才是要比的那一份
      await lockGameRows(tx, [row.id])
      const current = await tx.orm.public.game
        .where({ id: row.id })
        .select('introduction', 'pv_link')
        .first()
      // 规划是照锁外读到的那一份算的: 其间有人编辑过, 删段的偏移与结论都不作数
      if (
        !current ||
        current.introduction !== row.introduction ||
        current.pv_link !== row.pv_link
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
            pv_link: plan.pvLink
          })
      )
      if (plan.screenshots.length) {
        // 一条 INSERT 按 VALUES 的先后取 id: 截图按 id 升序显示, 就是原文里的先后。
        // 条目已经有截图 (新页面上传的) 时排在它们后面
        await tx.orm.public.game_screenshot.createAndCount(
          plan.screenshots.map((url) => ({ game_id: row.id, url }))
        )
      }
      await enqueueSearchOutbox(tx, row.id)
      recordKunChanges(ctx, [
        { kind: 'game', gameId: row.id, uniqueId: row.unique_id }
      ])
    })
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

const migrateIntroSections = async () => {
  mkdirSync(path.dirname(outPath), { recursive: true })

  // 候选取宽: 提到这三个词之一的都读出来, 认不出的进报告。先定下 id 的名单再分批读正文,
  // 名单不随处理进度变
  const candidates = await prisma.orm.public.game
    .where((game) =>
      or(
        ...INTRO_SECTION_MARKERS.map((marker) =>
          game.introduction.like(containsPattern(marker))
        )
      )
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
      .select('id', 'unique_id', 'name', 'introduction', 'pv_link')
      .orderBy((game) => game.id.asc())
      .all()

    for (const row of rows) {
      counts.scanned++
      if (counts.scanned % PROGRESS_EVERY === 0) {
        console.log(`[${mode}] 已扫描 ${counts.scanned} / ${candidates.length}`)
      }
      const ident = { id: row.id, uniqueId: row.unique_id, name: row.name }
      const plan = planIntroSections({
        introduction: row.introduction,
        pvLink: row.pv_link
      })
      if (plan.kind === 'untouched') {
        counts.untouched++
        continue
      }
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

migrateIntroSections()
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
