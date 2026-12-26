import { kunExisting } from '~/server/db/rows'
import { prisma } from '~/prisma/index'
import type { KunTx } from '~/prisma/index'
import { deleteFileFromS3, uploadImageToS3 } from '~/lib/s3'
import { kunLog } from '~/lib/log.server'
import { kunTx } from '~/server/db/tx'
import { recordKunChanges } from '~/server/cache/publish'
import {
  enqueueSearchOutbox,
  kickSearchOutboxDrain
} from '~/server/search/sync'
import { purgeCloudflareCache } from '~/server/cdn/purgeCloudflareCache'
import { enqueueS3Deletion, kickS3DeletionDrain } from './s3Outbox'
import { isS3ObjectReferenced } from './references'
import {
  IMAGE_VERSION_DELETION_GRACE_MS,
  imageUrlOfKey,
  newGameBannerSet,
  gameBannerKeysFromPointer,
  gameBannerLegacyKeys
} from './imageObjects'
import type { GameBannerSet } from './imageObjects'

// 封面的「当前版本」只由 game.banner 指针裁决。一个版本是 server/storage/imageObjects.ts 给出的
// 一个随机目录, 写进去之后不再改; 换封面 = 写一组新对象 → game 行锁下换指针 → 旧的一组延迟入删除
// 写出箱。地址每次都是新的, 不再靠 Cloudflare purge 与浏览器强刷让新图生效

export interface EncodedGameBanner {
  banner: Buffer
  miniBanner: Buffer
  cardBanner: Buffer
  fullBanner?: Buffer
}

// 写一个版本的对象, 失败直接抛出。等全部写完 (成功或失败) 才返回: 一个失败就立刻抛的话, 其余还在
// 路上的写入可能落在调用方的清理之后, 留下没人回收的对象
export const putGameBannerSet = async (
  encoded: EncodedGameBanner,
  set: GameBannerSet
) => {
  const results = await Promise.allSettled([
    uploadImageToS3(set.keys.main, encoded.banner, 'image/avif'),
    uploadImageToS3(set.keys.mini, encoded.miniBanner, 'image/avif'),
    uploadImageToS3(set.keys.card, encoded.cardBanner, 'image/avif'),
    ...(encoded.fullBanner
      ? [uploadImageToS3(set.keys.full, encoded.fullBanner, 'image/avif')]
      : [])
  ])
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    throw failed.reason
  }
}

// 封面版本的回收入队, 删游戏与换封面共用这一个函数: 按指针 (game.banner) 推出那个版本目录下的
// 全部对象, 在调用方的事务里入删除写出箱, 与指针的改写或行的删除一起提交。delayMs 是宽限期 (换封面时
// 旧版本还被缓存里的页面引用), 不传即立即 (删游戏)。指针认不出 (外站地址、换过域名的存量) 时不入队,
// 只记一行: 留下孤儿, 不冒删错的险
export const enqueueGameBannerDeletion = async (
  client: KunTx,
  gameId: number,
  pointer: string,
  options: { delayMs?: number } = {}
) => {
  const keys = gameBannerKeysFromPointer(gameId, pointer)
  if (!keys.length) {
    if (pointer) {
      kunLog('banner.pointer_unrecognized', { gameId, pointer })
    }
    return
  }
  await enqueueS3Deletion(client, keys, options)
}

// 没被指针用上的新版本立即回收。经出箱而不是直接删: drain 删之前还会按指针再判一次在不在用
const recycleSet = async (set: GameBannerSet) => {
  await enqueueS3Deletion(prisma, Object.values(set.keys))
  kickS3DeletionDrain()
}

// 建档与换封面共用: 写一个新版本, 交回它的 key 与指针。在事务之外调用, 上传的几秒里不占着连接与
// 行锁。写失败时还没有事务替它清理, 就地回收这一组再抛; 写成之后, 把指针写进 game.banner 的那个
// 事务要在 kunTx 选项的 onRollback 里调 recycleUncommittedGameBanner
export const writeGameBannerVersion = async (
  gameId: number,
  encoded: EncodedGameBanner
): Promise<GameBannerSet> => {
  const set = newGameBannerSet(gameId)
  try {
    await putGameBannerSet(encoded, set)
  } catch (error) {
    await recycleSet(set).catch((cleanupError) =>
      kunLog(
        'banner.recycle_enqueue_failed',
        { gameId, keys: Object.values(set.keys).join(',') },
        cleanupError
      )
    )
    throw error
  }
  return set
}

// 换指针 / 建行的事务没有提交: 回收新版本。commit 抛错时结果不确定, 指针若已经是新版本就说明其实
// 提交了, 不回收 (drain 删之前还会再按指针判一次)。建档没提交时读不到行, 同样回收
export const recycleUncommittedGameBanner = async (
  gameId: number,
  set: GameBannerSet
) => {
  const current = await prisma.orm.public.game
    .where({ id: gameId })
    .select('banner')
    .first()
  if (current?.banner !== set.pointer) {
    await recycleSet(set)
  }
}

// 撤图时要删的旧对象。指针认不出 (存量换过域名、不在配置的图床下) 时退回本游戏固定目录的那一组:
// 改成版本目录之前, 换封面每次都原地覆盖固定目录, 撤图对这类行照旧生效。key 只落在本游戏自己的
// 封面目录下, 删之前仍逐个判一次在不在用
const discardedKeys = (gameId: number, pointer: string) => {
  const keys = gameBannerKeysFromPointer(gameId, pointer)
  return keys.length ? keys : gameBannerLegacyKeys(gameId)
}

// 先删源对象、再清 CDN: 反过来的话, 清完到删掉之间回源的请求 (列表缓存里的旧地址还要发几十秒)
// 会把旧图重新缓存到边缘, 源对象删了边缘照样回它。删失败的留给出箱重试, CDN 照样清
const discardNow = async (keys: string[]) => {
  for (const key of keys) {
    try {
      if (!(await isS3ObjectReferenced(prisma, key))) {
        await deleteFileFromS3(key)
      }
    } catch (error) {
      kunLog('s3.delete_failed', { via: 'banner.withdraw', key }, error)
    }
  }
  await purgeCloudflareCache(keys.map(imageUrlOfKey))
}

// discardOld: 换封面是为了撤下违规图片时, 旧版本不留宽限期、提交后立即删, 并清掉 CDN 上的旧地址。
// 代价是缓存里还拿着旧地址的页面 (最多几分钟) 显示裂图
// expectedPointer: 新图是从当前封面加工出来的 (migration/shrinkGameBanner.ts) 时, 带上加工前读到的
// 指针。行锁下对不上就不换: 其间有人换过封面, 换下去会用旧图盖掉新图
export const replaceGameBanner = async (
  gameId: number,
  encoded: EncodedGameBanner,
  options: { discardOld?: boolean; expectedPointer?: string } = {}
): Promise<{ banner: string } | string> => {
  const set = await writeGameBannerVersion(gameId, encoded)

  return kunTx(
    'game.banner.replace',
    async (ctx) => {
      const { tx } = ctx
      // 只取这一把 game 行锁, 与删游戏 (先锁资源行、再删 game 行) 不成环。删游戏先拿到锁的话这里读
      // 不到行, 新版本由 onRollback 回收; 这里先拿到的话, 删游戏的 RETURNING 读到的就是新指针。
      // banner 不是键列: FOR NO KEY UPDATE 与并发换封面、删游戏、编辑互斥, 不挡只经外键对 game 行取
      // KEY SHARE 的插入 (server/db/locks.ts 的 lockGameRows 同一约定); 会让计数触发器去 UPDATE game
      // 的插入 (收藏、公开的游戏级评论、公开资源) 仍要等到本事务结束
      const game = await tx.orm.public.game
        .where({ id: gameId })
        .select('banner', 'unique_id')
        .forNoKeyUpdate()
        .first()
      if (!game) {
        return ctx.fail('这个 Galgame 不存在')
      }
      if (
        options.expectedPointer !== undefined &&
        game.banner !== options.expectedPointer
      ) {
        return ctx.fail('封面在处理期间被换过')
      }

      kunExisting(
        await tx.orm.public.game
          .where({ id: gameId })
          .select('id')
          .updateFirst({ banner: set.pointer })
      )
      await enqueueSearchOutbox(tx, gameId)
      if (options.discardOld) {
        const oldKeys = discardedKeys(gameId, game.banner)
        // 立即入队是兜底: 提交之后马上删, 删失败的由 drain 重试
        await enqueueS3Deletion(tx, oldKeys)
        ctx.afterCommit('discardOld', () => discardNow(oldKeys))
      } else {
        await enqueueGameBannerDeletion(tx, gameId, game.banner, {
          delayMs: IMAGE_VERSION_DELETION_GRACE_MS
        })
      }
      recordKunChanges(ctx, [
        { kind: 'game', gameId, uniqueId: game.unique_id }
      ])
      ctx.afterCommit('searchKick', () => kickSearchOutboxDrain())
      return { banner: set.pointer }
    },
    { onRollback: () => recycleUncommittedGameBanner(gameId, set) }
  )
}
