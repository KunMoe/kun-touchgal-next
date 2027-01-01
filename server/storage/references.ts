import { GAME_OBJECT_DIR } from './gameObjectDir'
import {
  isGameBannerPointerIn,
  isGameScreenshotUrlOf,
  parseGameBannerKey,
  parseGameScreenshotKey
} from './imageObjects'
import type { KunTx } from '~/prisma/index'

type RefDb = Pick<KunTx, 'orm'>

// S3 对象还有没有人在用, 只由这里向 PostgreSQL 确认。调用方是删除写出箱的消费者
// (drainS3DeletionOutbox) 与撤图时提交后的立即删除 (gameBanner.ts 的 discardNow): 入队端各自推断「本行独占本对象」, 但直传迁移 (bcc2c48f) 之前
// 的对象按「游戏 + 内容 BLAKE3 + 文件名」寻址, 同一游戏重复上传同一文件的几条链接共用一个
// 对象, 入队端怎么写都会删掉别人的文件。
//
// 引用就是 s3_key 精确相等, 走 game_resource_link_s3_key_idx 的索引点查。早先 s3_key 为空的
// 历史行另按 content 尾段匹配; 2026-11-19 生产回填 (migration/backfillResourceLinkS3Key.ts,
// 已移出仓库, 取回用 git show 553662bc:migration/backfillResourceLinkS3Key.ts) 报告剩余 0 行之后
// 收窄成现在这样。库若从那之前的备份恢复, 先跑该脚本到剩余 0 行再放开删除, 否则会删掉共享对象。
// 前提是不再有 storage = 's3' 而 s3_key 为空的行: 新建资源的 s3 链接都带 bind 的随机 key, 编辑保留的
// 链接从原行复制 s3_key, 申诉不改 s3_key。
// 判错的方向只有一个危险: 把在用判成无引用。多判成在用只会留下孤儿。
//
// 写入不变量 (消费端点查不加锁的依据): 对既有 key 新建引用, 只能在持有旧引用行的行锁下、同一
// 事务内复制 (今天只有 app/api/game/resource/update.ts 的保留分支); 任何新 key 必须带随机段
// (bind 的 finalKey)。于是引用集合只会原子地「非空 → 非空」或「非空 → 空」, 「空 → 非空」
// 只发生在没人入队过的新 key 上。今后写 S3 key 的地方 (差分更新、上传会话、版本化指针列)
// 要守住这一条, 写 storage = 's3' 的行必须同时写 s3_key, 并在这里补上各自的持有者分支。
//
// 封面版本 (patch/{id}/banner/...) 的持有者是 game.banner: 指针指向这个版本目录就算在用。新版本的
// 目录带随机段 (newGameBannerSet), 存量的固定目录不会再被写回指针, 所以同样只有「非空 → 空」。
// 换封面在 game 行锁下换指针、旧版本延迟入队, 删游戏随行删除入队, 这一支只是第二道守卫: commit 结果
// 不确定时回收了新版本, 或者以后有谁把在用的版本入了队
//
// 游戏截图 (patch/{id}/screenshot/{uuid}/ 下的大图与小图, 以及只存一个对象时期的
// patch/{id}/screenshot/{uuid}.avif) 的持有者是 game_screenshot.url: 它指的是大图, 这个游戏有一行指向
// 这张截图的大图, 它的两个对象就都算在用。目录带随机段, 行只增删、不改指向, 同样只有「非空 → 空」。
// 删截图与删游戏随行删除入队; 这一支接住的是上传之后事务 commit 结果不确定时的回收
// (server/storage/gameScreenshot.ts)
export const isS3ObjectReferenced = async (
  db: RefDb,
  key: string
): Promise<boolean> => {
  const banner = parseGameBannerKey(key)
  if (banner) {
    const game = await db.orm.public.game
      .where({ id: banner.gameId })
      .select('banner')
      .first()
    return game ? isGameBannerPointerIn(game.banner, banner.dir) : false
  }

  const screenshot = parseGameScreenshotKey(key)
  if (screenshot) {
    // 一个游戏的截图至多几十行, 走 game_screenshot_game_id_idx 取回来再比
    const rows = await db.orm.public.game_screenshot
      .where({ game_id: screenshot.gameId })
      .select('url')
      .all()
    return rows.some((row) =>
      isGameScreenshotUrlOf(row.url, screenshot.pointerKey)
    )
  }

  const link = await db.orm.public.game_resource_link
    .where({ s3_key: key })
    .select('id')
    .first()
  return link !== null
}

const LEGACY_RESOURCE_KEY = new RegExp(
  `/(${GAME_OBJECT_DIR}/\\d+/resource/.+)$`
)

// 历史行的对象 key: content 里第一个「/patch/<数字>/resource/」之后 (含) 的尾段 (content 以
// '/' + 返回值结尾)。回填 s3_key 以它为主公式。
export const keyFromContent = (content: string): string | null =>
  LEGACY_RESOURCE_KEY.exec(content)?.[1] ?? null
