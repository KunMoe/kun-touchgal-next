import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import { uploadImageToS3 } from '~/lib/s3'
import { kunLog } from '~/lib/log.server'
import { kunTx } from '~/server/db/tx'
import { lockGameRows } from '~/server/db/locks'
import { recordKunChanges } from '~/server/cache/publish'
import { GAME_SCREENSHOT_LIMIT } from '~/constants/galgame'
import { enqueueS3Deletion, kickS3DeletionDrain } from './s3Outbox'
import {
  gameScreenshotKeyFromUrl,
  newGameScreenshotObject
} from './imageObjects'
import type { GameScreenshotObject } from './imageObjects'
import type { GameScreenshot } from '~/types/api/game'

// 游戏截图的增删。一张截图是 game_screenshot 的一行加 (本站上传的) 一个 S3 对象, 行只增删、不改指向。
// 与换封面同一个次序: 事务之外先把对象写好, 事务里只建行; 没有提交的对象经删除写出箱回收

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
const recycleObject = async (object: GameScreenshotObject) => {
  await enqueueS3Deletion(prisma, [object.key])
  kickS3DeletionDrain()
}

// image: app/api/game/screenshot/_upload.ts 编好的 AVIF。成功时返回这个游戏现在的全部截图
export const addGameScreenshot = async (
  gameId: number,
  image: Buffer
): Promise<{ screenshots: GameScreenshot[] } | string> => {
  const game = await prisma.orm.public.game
    .where({ id: gameId })
    .select('unique_id')
    .first()
  if (!game) {
    return '这个 Galgame 不存在'
  }

  const object = newGameScreenshotObject(gameId)
  try {
    await uploadImageToS3(object.key, image, 'image/avif')
  } catch (error) {
    // 应答丢了的 PUT 可能其实写成了。这里还没有事务替它清理, 就地回收再抛
    await recycleObject(object).catch((cleanupError) =>
      kunLog(
        'screenshot.recycle_enqueue_failed',
        { gameId, key: object.key },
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
        url: object.url
      })
      recordKunChanges(ctx, [
        { kind: 'game', gameId, uniqueId: game.unique_id }
      ])
      return {
        screenshots: [...existing, { id: created.id, url: created.url }]
      }
    },
    {
      // 对象在事务开始之前就已上传: 没有提交 (张数已满、游戏被删、连事务没开起来) 时回收
      onRollback: () => recycleObject(object),
      violations: { foreignKey: '这个 Galgame 不存在' }
    }
  )
}

// 删掉一张截图, 对象随行删除入删除写出箱、提交后立即回收 (不留宽限期: 删截图常常是撤下不合适的图)。
// 从简介搬来的存量地址认不出 key, 只删行。成功时返回这个游戏剩下的全部截图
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

    const key = gameScreenshotKeyFromUrl(gameId, deleted.url)
    if (key) {
      await enqueueS3Deletion(tx, [key])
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
  const keys = screenshots.flatMap(
    (screenshot) => gameScreenshotKeyFromUrl(gameId, screenshot.url) ?? []
  )
  if (keys.length) {
    await enqueueS3Deletion(tx, keys)
  }
}
