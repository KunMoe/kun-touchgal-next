// lib/s3 在导入时就用环境变量建客户端, .env 必须先于它加载
import 'dotenv/config'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { redis } from '~/lib/redis'
import { awsStatusOf } from '~/lib/resilience/failure'
import { getFileFromS3 } from '~/lib/s3'
import {
  positiveInteger,
  probeMissingStatus
} from '~/migration/backfillGameBannerCard'
import { closePrisma, prisma } from '~/prisma/index'
import { GAME_BANNER_LIST_PLAN } from '~/server/image/gameBannerList'
import {
  ImageRejection,
  admitImage,
  encodeVariants
} from '~/server/image/pipeline'
import { drainSearchOutboxUntilEmpty } from '~/server/search/sync'
import { replaceGameBanner } from '~/server/storage/gameBanner'
import { gameBannerKeysFromPointer } from '~/server/storage/imageObjects'
import type { VariantPlan } from '~/server/image/pipeline'

// 一次性缩图: 作品页的封面不分设备都下载主图, 浏览量靠前的作品里有一部分主图宽到 1920 (都是存量, 现在
// 上传的主图封顶 1280 宽, 见 app/api/edit/_upload.ts)。把它们重编成 1280 宽, 经 replaceGameBanner 换成
// 新版本。默认只预演 (读主图、编码、报体积, 不写), 加 --apply 才换; 可以随时中断、重复跑 (换过的主图不再
// 超过 1280 宽)。
//   pnpm exec esno migration/shrinkGameBanner.ts
//   nice -n 10 pnpm exec esno migration/shrinkGameBanner.ts --apply --limit=5
//   nice -n 10 pnpm exec esno migration/shrinkGameBanner.ts --apply
//
// --top=N     看浏览量最高的 N 部, 默认 500
// --limit=N   换满 (预演时是找到) N 部就停, 试跑用
// --backup=D  原主图备份到哪个目录, 默认 migration/backup/banner-main-<时间>/ (不入库)
//
// 前提: 在线的版本已经会写、也会回收卡片图 (banner-card.avif), 新版本自带它。
//
// 灯箱看的是 banner-full.avif。已有的原样带到新版本; 没有的 (带原图上传之前的老封面, 占多数) 拿旧
// 主图的原始字节当它, 点开看到的还是原来的尺寸。两种情形都不重编大图。
//
// 旧版本 24 小时后由删除写出箱回收, 动手之前先把原主图存进备份目录: <id>.avif 是原始字节,
// manifest.jsonl 每部一行 (原来的地址与尺寸)。要还原某一部, 在页面上把备份的那张重新换成封面

const TARGET_WIDTH = 1280
// 本地库浏览量前 500 部里有 97 部主图超过 1280 宽, 平均 160 KB; 这组参数编出来平均 81 KB, 缩到手机
// 3 倍屏的 1098 宽与旧主图比, SSIMULACRA2 平均 77、最低 70
const SHRUNK_BANNER_PLAN = {
  banner: { width: TARGET_WIDTH, height: null, quality: 55, maxMB: 5 },
  ...GAME_BANNER_LIST_PLAN
} as const satisfies VariantPlan<'banner' | 'miniBanner' | 'cardBanner'>
// 省不到两成的不换: 主图本来就压得很小, 不值得再损失一次画质
const MAX_SIZE_RATIO = 0.8

// 连着失败这么多部就停: 多半是存储或库出了问题, 再往下跑也是失败
const MAX_CONSECUTIVE_FAILURES = 5
const REQUEST_TIMEOUT_MS = 60_000
const BACKUP_ROOT = fileURLToPath(new URL('./backup/', import.meta.url))

interface ShrinkOptions {
  apply: boolean
  backupDir: string
  top?: number
  limit?: number
}

type Outcome =
  | 'narrow'
  | 'notSmaller'
  | 'shrinkable'
  | 'replaced'
  | 'unrecognized'
  | 'sourceMissing'
  | 'superseded'

const toKB = (bytes: number) => `${Math.round(bytes / 1024)} KB`

export const shrinkGameBanners = async ({
  apply,
  backupDir,
  top = 500,
  limit = Infinity
}: ShrinkOptions) => {
  const counts: Record<Outcome | 'scanned' | 'failed', number> = {
    scanned: 0,
    narrow: 0,
    notSmaller: 0,
    shrinkable: 0,
    replaced: 0,
    unrecognized: 0,
    sourceMissing: 0,
    superseded: 0,
    failed: 0
  }
  // 换了的 (预演时是会换的) 主图, 前后各多少字节
  const bytes = { before: 0, after: 0 }

  const missingStatus = await probeMissingStatus()
  const readObject = async (key: string) => {
    try {
      return await getFileFromS3(key, AbortSignal.timeout(REQUEST_TIMEOUT_MS))
    } catch (error) {
      if (awsStatusOf(error) === missingStatus) {
        return null
      }
      throw error
    }
  }

  const processGame = async (id: number, pointer: string): Promise<Outcome> => {
    const [mainKey, , , fullKey] = gameBannerKeysFromPointer(id, pointer)
    if (!mainKey || !fullKey) {
      return 'unrecognized'
    }
    const main = await readObject(mainKey)
    if (!main) {
      return 'sourceMissing'
    }
    const image = await admitImage(new Uint8Array(main).buffer)
    if (image instanceof ImageRejection) {
      throw new Error(image.message)
    }
    if (image.width <= TARGET_WIDTH) {
      return 'narrow'
    }
    const encoded = await encodeVariants(image, SHRUNK_BANNER_PLAN)
    if (encoded instanceof ImageRejection) {
      throw new Error(encoded.message)
    }
    if (encoded.banner.length > main.length * MAX_SIZE_RATIO) {
      return 'notSmaller'
    }
    const full = await readObject(fullKey)

    if (apply) {
      await writeFile(path.join(backupDir, `${id}.avif`), main)
      await appendFile(
        path.join(backupDir, 'manifest.jsonl'),
        `${JSON.stringify({ id, banner: pointer, width: image.width, height: image.height, bytes: main.length, hadFull: full !== null })}\n`
      )
      const result = await replaceGameBanner(
        id,
        { ...encoded, fullBanner: full ?? main },
        { expectedPointer: pointer }
      )
      if (typeof result === 'string') {
        console.warn(`[superseded] id=${id} ${result}`)
        return 'superseded'
      }
    }

    bytes.before += main.length
    bytes.after += encoded.banner.length
    console.log(
      `[${apply ? 'replaced' : 'shrinkable'}] id=${id} ${image.width}×${image.height} ${toKB(main.length)} → ${toKB(encoded.banner.length)}, 大图${full ? '沿用已有的' : '用旧主图'}`
    )
    return apply ? 'replaced' : 'shrinkable'
  }

  if (apply) {
    await mkdir(backupDir, { recursive: true })
  }
  const games = await prisma.orm.public.game
    .select('id', 'banner')
    .orderBy([(game) => game.view.desc(), (game) => game.id.desc()])
    .limit(top)
    .all()

  let consecutiveFailures = 0
  for (const { id, banner } of games) {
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
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      throw new Error(
        `连续 ${consecutiveFailures} 部失败, 停在 id=${id}: ${JSON.stringify(counts)}`
      )
    }
    if (counts.shrinkable + counts.replaced >= limit) {
      break
    }
  }

  return { counts, bytes }
}

const main = async () => {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      top: { type: 'string' },
      limit: { type: 'string' },
      backup: { type: 'string' }
    }
  })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupDir = path.resolve(
    values.backup ?? path.join(BACKUP_ROOT, `banner-main-${stamp}`)
  )
  const { counts, bytes } = await shrinkGameBanners({
    apply: values.apply,
    backupDir,
    top: positiveInteger('top', values.top),
    limit: positiveInteger('limit', values.limit)
  }).finally(async () => {
    // 每换一部都会在本进程里触发一次索引写入, 换封面不等它: 关连接之前先等它做完。写不完的留在
    // 出箱里, 由 cron 进程接着写
    if (values.apply) {
      await drainSearchOutboxUntilEmpty({ stallMs: 60_000 }).catch((error) =>
        console.warn(error)
      )
    }
  })

  console.table(counts)
  console.log(
    `${values.apply ? '已换' : '待换'} ${counts.replaced + counts.shrinkable} 部 (${toKB(bytes.before)} → ${toKB(bytes.after)}), 失败 ${counts.failed} 部`
  )
  if (values.apply) {
    console.log(`原主图备份: ${backupDir}`)
  }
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
    .finally(async () => {
      await closePrisma()
      // lazyConnect 的 redis 一旦被缓存失效触发建连, 不断开进程不退出
      redis.disconnect()
    })
}
