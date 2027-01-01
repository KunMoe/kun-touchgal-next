import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import { uploadImageToS3 } from '~/lib/s3'
import { kunLog } from '~/lib/log.server'
import { kunTx } from '~/server/db/tx'
import { lockGameRows } from '~/server/db/locks'
import { recordKunChanges } from '~/server/cache/publish'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { enqueueS3Deletion, kickS3DeletionDrain } from './s3Outbox'
import { gameScreenshotKeysFromUrl, newGameScreenshotSet } from './imageObjects'
import type { GameScreenshotSet } from './imageObjects'
import type { GameScreenshot } from '~/types/api/game'

// 游戏截图的增删。一张截图是 game_screenshot 的一行加 (本站上传的) 一组 S3 对象: 点开灯箱看的大图与
// 页面上截图格子里显示的小图, 行的 url 指大图 (key 见 server/storage/imageObjects.ts)。行只增删、不改指向。
// 与换封面同一个次序: 事务之外先把对象写好, 事务里只建行; 没有提交的对象经删除写出箱回收

// app/api/game/screenshot/_upload.ts 编好的两份 AVIF
export interface EncodedGameScreenshot {
  screenshot: Buffer
  miniScreenshot: Buffer
}

// 作品页与写接口的应答读同一份: 按 id 升序, 即上传的先后
export const listGameScreenshots = async (
  db: Pick<KunTx, 'orm'>,
  gameId: number
): Promise<GameScreenshot[]> =>
  db.orm.public.game_screenshot
    .where({ game_id: gameId })
    .select('id', 'url')
    .orderBy((screenshot) => screenshot.id.asc())
    .all()

// 经出箱而不是直接删: drain 删之前按 game_screenshot 再判一次在不在用 (references.ts), commit 结果不确定、
// 行其实已经落库时不会删错
const recycleSet = async (set: GameScreenshotSet) => {
  await enqueueS3Deletion(prisma, Object.values(set.keys))
  kickS3DeletionDrain()
}

// 等两个对象都写完 (成功或失败) 才返回: 一个失败就立刻抛的话, 另一个还在路上的写入可能落在调用方的
// 回收之后, 留下没人回收的对象
const putGameScreenshotSet = async (
  encoded: EncodedGameScreenshot,
  set: GameScreenshotSet
) => {
  const results = await Promise.allSettled([
    uploadImageToS3(set.keys.full, encoded.screenshot, 'image/avif'),
    uploadImageToS3(set.keys.mini, encoded.miniScreenshot, 'image/avif')
  ])
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
}

// 成功时返回这个游戏现在的全部截图
export const addGameScreenshot = async (
  gameId: number,
  encoded: EncodedGameScreenshot
): Promise<{ screenshots: GameScreenshot[] } | string> => {
  const game = await prisma.orm.public.game
    .where({ id: gameId })
    .select('unique_id')
    .first()
  if (!game) {
    return '这个 Galgame 不存在'
  }

  const set = newGameScreenshotSet(gameId)
  try {
    await putGameScreenshotSet(encoded, set)
  } catch (error) {
    // 另一个对象可能已经写成, 应答丢了的 PUT 也可能其实写成了。这里还没有事务替它清理, 整组就地回收再抛
    await recycleSet(set).catch((cleanupError) =>
      kunLog(
        'screenshot.recycle_enqueue_failed',
        { gameId, keys: Object.values(set.keys).join(',') },
        cleanupError
      )
    )
    throw error
  }

  return kunTx(
    'game.screenshot.add',
    async (ctx) => {
      const { tx } = ctx
      // 只取这一把 game 行锁 (LOCK_PROTOCOL 规则 M 的 lockGameRows): 同一个游戏的并发上传在这里排队,
      // 下面数到的张数才作数; 删游戏 (FOR UPDATE) 也与它互斥, 先删掉的话下面的插入撞外键
      await lockGameRows(tx, [gameId])
      const existing = await listGameScreenshots(tx, gameId)
      if (existing.length >= GAME_SCREENSHOT_LIMIT) {
        return ctx.fail(`一个游戏最多 ${GAME_SCREENSHOT_LIMIT} 张截图`)
      }

      const created = await tx.orm.public.game_screenshot.create({
        game_id: gameId,
        url: set.url
      })
      recordKunChanges(ctx, [
        { kind: 'game', gameId, uniqueId: game.unique_id }
      ])
      return {
        screenshots: [...existing, { id: created.id, url: created.url }]
      }
    },
    {
      // 两个对象在事务开始之前就已上传: 没有提交 (张数已满、游戏被删、连事务没开起来) 时回收
      onRollback: () => recycleSet(set),
      violations: { foreignKey: '这个 Galgame 不存在' }
    }
  )
}

// 删掉一张截图, 它的对象 (大图与小图) 随行删除入删除写出箱、提交后立即回收 (不留宽限期: 删截图常常是
// 撤下不合适的图)。从简介搬来的存量地址认不出 key, 只删行。成功时返回这个游戏剩下的全部截图
export const removeGameScreenshot = async (
  gameId: number,
  screenshotId: number
): Promise<{ screenshots: GameScreenshot[] } | string> => {
  const game = await prisma.orm.public.game
    .where({ id: gameId })
    .select('unique_id')
    .first()
  if (!game) {
    return '这个 Galgame 不存在'
  }

  return kunTx('game.screenshot.remove', async (ctx) => {
    const { tx } = ctx
    // 与加截图同一把 game 行锁, 先于截图行与出箱行: 删游戏是「game 行 → 截图对象入出箱 → 级联删截图行」,
    // 这里不先拿 game 行的话就是「截图行 → 出箱行」, 两边撞上同一张截图时按语句顺序会互等 (读代码得出,
    // 窗口只有两条语句之间, 真库上并发跑没有撞出来过)
    await lockGameRows(tx, [gameId])
    // 单条 DELETE … RETURNING。带上 game_id, 别的游戏的截图删不到
    const deleted = await tx.orm.public.game_screenshot
      .where({ id: screenshotId, game_id: gameId })
      .deleteFirst()
    if (!deleted) {
      return ctx.fail('这张截图不存在, 可能已经被删除')
    }

    const keys = gameScreenshotKeysFromUrl(gameId, deleted.url)
    if (keys.length) {
      await enqueueS3Deletion(tx, keys)
      ctx.afterCommit('s3Kick', () => kickS3DeletionDrain())
    }
    recordKunChanges(ctx, [{ kind: 'game', gameId, uniqueId: game.unique_id }])
    return { screenshots: await listGameScreenshots(tx, gameId) }
  })
}

// 删游戏时回收它的截图对象: 行随 game 级联删除, 这里只入队。在调用方的事务里、game 行锁之后读
export const enqueueGameScreenshotDeletions = async (
  tx: KunTx,
  gameId: number
) => {
  const screenshots = await listGameScreenshots(tx, gameId)
  const keys = screenshots.flatMap((screenshot) =>
    gameScreenshotKeysFromUrl(gameId, screenshot.url)
  )
  if (keys.length) {
    await enqueueS3Deletion(tx, keys)
  }
}
