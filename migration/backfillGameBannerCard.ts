// lib/s3 在导入时就用环境变量建客户端, .env 必须先于它加载
import 'dotenv/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { getFileFromS3, headObject, uploadImageToS3 } from '~/lib/s3'
import { awsStatusOf } from '~/lib/resilience/failure'
import { closePrisma, prisma } from '~/prisma/index'
import { encodeGameBannerCard } from '~/server/image/gameBannerList'
import { ImageRejection, admitImage } from '~/server/image/pipeline'
import {
  gameBannerKeysFromPointer,
  isGameBannerPointerIn,
  newGameBannerSet,
  parseGameBannerKey
} from '~/server/storage/imageObjects'
import { enqueueS3Deletion } from '~/server/storage/s3Outbox'

// 一次性补图: 给存量封面补上列表卡片图 (banner-card.avif), 从桶里的主图编出来。默认只预演 (逐部查
// 卡片图在不在), 加 --apply 才写。只写缺的那一个对象, 不改库、不覆盖已有对象; 可以随时中断、重复跑。
//   pnpm exec esno migration/backfillGameBannerCard.ts
//   nice -n 10 pnpm exec esno migration/backfillGameBannerCard.ts --apply --limit=20
//   nice -n 10 pnpm exec esno migration/backfillGameBannerCard.ts --apply
//
// --limit=N        补满 (预演时是找到) N 部就停, 试跑用; 手上在做的会做完, 可能多出几部
// --concurrency=N  同时处理几部, 默认 4 (编码另由 server/image/encodeLimit.ts 限在两个)
//
// 顺序不能换:
//   1. 部署带着这个脚本的版本: 从它起上传会写卡片图, 换封面与删游戏会回收卡片图。更早跑的话, 补出来
//      的图没人回收
//   2. 在生产跑到预演报「待补 0」
//   3. 把 utils/imageVariant.ts 的 GAME_BANNER_CARD_READY 改成 true, 再部署一次
//
// 主图不在桶里的 (sourceMissing) 补不出来, 卡片照旧回落到默认图; 指针认不出的 (unrecognized) 不在
// 配置的图床下, 同样补不了。两者只计数、列出 id, 不算待补

const PAGE_SIZE = 200
const PROGRESS_EVERY = 500
// 连着失败这么多部就停: 多半是存储或网络出了问题, 再往下跑也是失败
const MAX_CONSECUTIVE_FAILURES = 20
const REQUEST_TIMEOUT_MS = 60_000

interface BackfillOptions {
  apply: boolean
  limit?: number
  concurrency?: number
}

type Outcome =
  | 'exists'
  | 'missing'
  | 'written'
  | 'unrecognized'
  | 'sourceMissing'
  | 'superseded'

const timeout = () => AbortSignal.timeout(REQUEST_TIMEOUT_MS)

// 凭据没有列目录的权限时, 有的存储对不存在的对象回 403 而不是 404: 先拿一个不可能存在的 key 问一次。
// 凭据本身错了也是 403, 那样取主图会失败, 由连续失败的上限停下
export const probeMissingStatus = async () => {
  try {
    await headObject(newGameBannerSet(0).keys.card, timeout())
  } catch (error) {
    const status = awsStatusOf(error)
    if (status === 404 || status === 403) {
      return status
    }
    throw error
  }
  throw new Error('存储对不存在的对象也回成功, 判断不了缺哪些')
}

export const backfillGameBannerCards = async ({
  apply,
  limit = Infinity,
  concurrency = 4
}: BackfillOptions) => {
  const counts: Record<Outcome | 'scanned' | 'failed', number> = {
    scanned: 0,
    exists: 0,
    missing: 0,
    written: 0,
    unrecognized: 0,
    sourceMissing: 0,
    superseded: 0,
    failed: 0
  }
  const missingStatus = await probeMissingStatus()

  const orMissing = async <T>(request: Promise<T>): Promise<T | null> => {
    try {
      return await request
    } catch (error) {
      if (awsStatusOf(error) === missingStatus) {
        return null
      }
      throw error
    }
  }

  const processGame = async (id: number, banner: string): Promise<Outcome> => {
    const [mainKey, , cardKey] = gameBannerKeysFromPointer(id, banner)
    if (!mainKey || !cardKey) {
      return 'unrecognized'
    }
    if (await orMissing(headObject(cardKey, timeout()))) {
      return 'exists'
    }
    if (!apply) {
      return 'missing'
    }

    const main = await orMissing(getFileFromS3(mainKey, timeout()))
    if (!main) {
      return 'sourceMissing'
    }
    const image = await admitImage(new Uint8Array(main).buffer)
    if (image instanceof ImageRejection) {
      throw new Error(image.message)
    }
    const card = await encodeGameBannerCard(main, image)
    if (card instanceof ImageRejection) {
      throw new Error(card.message)
    }
    await uploadImageToS3(cardKey, card, 'image/avif')

    // 编码的这一会儿里封面可能被换掉或撤下、游戏可能被删: 那边的回收也许在写入之前就跑过了, 这里
    // 补一次入队, 由 cron 的 drain 删 (删之前还会按指针再判一次在不在用)
    const current = await prisma.orm.public.game
      .where({ id })
      .select('banner')
      .first()
    const version = parseGameBannerKey(cardKey)
    if (
      !current ||
      !version ||
      !isGameBannerPointerIn(current.banner, version.dir)
    ) {
      await enqueueS3Deletion(prisma, [cardKey])
      return 'superseded'
    }
    return 'written'
  }

  let consecutiveFailures = 0
  let cursorId = 0
  const reachedLimit = () => counts.missing + counts.written >= limit

  while (!reachedLimit()) {
    const batch = await prisma.orm.public.game
      .where((game) => game.id.gt(cursorId))
      .select('id', 'banner')
      .orderBy((game) => game.id.asc())
      .limit(PAGE_SIZE)
      .all()
    if (batch.length === 0) {
      break
    }
    cursorId = batch[batch.length - 1].id

    const queue = batch.values()
    const work = async () => {
      for (const { id, banner } of queue) {
        try {
          const outcome = await processGame(id, banner)
          counts[outcome]++
          consecutiveFailures = 0
          if (outcome === 'unrecognized' || outcome === 'sourceMissing') {
            console.warn(`[${outcome}] id=${id} ${banner}`)
          }
        } catch (error) {
          counts.failed++
          consecutiveFailures++
          console.error(`[failed] id=${id}`, error)
        }
        counts.scanned++
        if (counts.scanned % PROGRESS_EVERY === 0) {
          console.log(`已处理 ${counts.scanned} 部`, JSON.stringify(counts))
        }
        if (reachedLimit() || consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          return
        }
      }
    }
    await Promise.all(Array.from({ length: concurrency }, work))

    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      throw new Error(
        `连续 ${consecutiveFailures} 部失败, 停在 id=${cursorId} 之前: ${JSON.stringify(counts)}`
      )
    }
  }

  return counts
}

export const positiveInteger = (name: string, value: string | undefined) => {
  if (value === undefined) {
    return undefined
  }
  const parsed = Number(value)
  if (!(Number.isInteger(parsed) && parsed > 0)) {
    throw new Error(`--${name} 要是正整数, 收到的是 ${value}`)
  }
  return parsed
}

const main = async () => {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      limit: { type: 'string' },
      concurrency: { type: 'string' }
    }
  })
  const counts = await backfillGameBannerCards({
    apply: values.apply,
    limit: positiveInteger('limit', values.limit),
    concurrency: positiveInteger('concurrency', values.concurrency)
  })
  console.table(counts)
  console.log(
    values.apply
      ? `已补 ${counts.written} 部, 失败 ${counts.failed} 部`
      : `待补 ${counts.missing} 部, 失败 ${counts.failed} 部`
  )
  if (counts.failed > 0) {
    process.exitCode = 1
  }
}

// 仅在被直接执行时运行, 使单测可以只导入函数
const isDirectRun =
  !!process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  main()
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
    .finally(() => closePrisma())
}
