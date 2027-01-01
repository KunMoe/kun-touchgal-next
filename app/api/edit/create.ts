import crypto from 'crypto'
import * as z from 'zod'
import { kunSql } from '~/prisma/builder'
import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { kunTx } from '~/server/db/tx'
import { creditGalgamePublish } from '~/server/points/account'
import { encodeGameBanner } from './_upload'
import {
  recycleUncommittedGameBanner,
  writeGameBannerVersion
} from '~/server/storage/gameBanner'
import { gameCreateSchema } from '~/validations/edit'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { postToIndexNow } from './_postToIndexNow'
import { processSubmittedExternalData } from './processExternalData'
import {
  normalizeGalgameExternalIds,
  normalizeOfficialLink,
  normalizePvLink
} from './_editFields'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import {
  enqueueSearchOutbox,
  kickSearchOutboxDrain
} from '~/server/search/sync'

// 事务之外先取好 game 的 id: 封面的 S3 key 带着它, 上传就能排在事务之前。与 game.create 走同一个
// 序列, 不会与别的建档撞号; 之后没建成的话这个号作废 (回滚本来也不退号)
const reserveGameId = async () => {
  const [{ id }] = await prisma.query(
    kunSql`SELECT nextval(pg_get_serial_sequence('game', 'id'))::int AS id`
      .returnsRow({ id: 'pg/int4@1' })
      .build()
  )
  return id
}

type CreateGalgameInput = Omit<
  z.infer<typeof gameCreateSchema>,
  'alias' | 'tag' | 'banner' | 'bannerOriginal'
> & {
  alias: string[]
  tag: string[]
  banner: ArrayBuffer
  bannerOriginal?: ArrayBuffer
}

export const createGalgame = async (input: CreateGalgameInput, uid: number) => {
  const {
    name,
    dlsiteCircleName,
    dlsiteCircleLink,
    vndbTags,
    vndbDevelopers,
    bangumiTags,
    bangumiDevelopers,
    steamTags,
    steamDevelopers,
    dlsiteTags,
    alias,
    banner,
    bannerOriginal,
    tag,
    introduction,
    released,
    contentLimit,
    officialLink,
    pvLink
  } = input

  const galgameUniqueId = crypto.randomBytes(4).toString('hex')

  const {
    vndbId: normalizedVndbId,
    vndbRelationId: normalizedVndbRelationId,
    bangumiId: normalizedBangumiId,
    steamId: normalizedSteamId,
    dlsiteCode: normalizedDlsiteCode
  } = normalizeGalgameExternalIds(input)
  const [vndbGame, dlsiteGame, bangumiGame, steamGame] = await Promise.all([
    // 查询与即将写入的 (vndb_id, vndb_relation_id) 形态完全一致的行(空值按 null
    // 匹配): 单独 vndb_id / 单独 relation_id 也不允许重复, 但同 vndb_id 不同
    // relation 的共存不受影响. 并发兜底除组合唯一索引外还有两个 schema 无法声明的
    // 部分唯一索引, 见 db/migrations/0007_patch_vndb_solo_unique.notx.sql
    normalizedVndbId || normalizedVndbRelationId
      ? prisma.orm.public.game
          .where({
            vndb_id: normalizedVndbId ? normalizedVndbId : null,
            vndb_relation_id: normalizedVndbRelationId
              ? normalizedVndbRelationId
              : null
          })
          .select('unique_id')
          .first()
      : null,
    normalizedDlsiteCode
      ? prisma.orm.public.game
          .where({ dlsite_code: normalizedDlsiteCode })
          .select('unique_id')
          .first()
      : null,
    normalizedBangumiId !== null
      ? prisma.orm.public.game
          .where({ bangumi_id: normalizedBangumiId })
          .select('unique_id')
          .first()
      : null,
    normalizedSteamId !== null
      ? prisma.orm.public.game
          .where({ steam_id: normalizedSteamId })
          .select('unique_id')
          .first()
      : null
  ])

  if (vndbGame) {
    if (normalizedVndbId && normalizedVndbRelationId) {
      return `Galgame VNDB ID 与 Relation ID 的组合与游戏 ID 为 ${vndbGame.unique_id} 的游戏重复`
    }
    return normalizedVndbId
      ? `Galgame VNDB ID 与游戏 ID 为 ${vndbGame.unique_id} 的游戏重复`
      : `Galgame VNDB Relation ID 与游戏 ID 为 ${vndbGame.unique_id} 的游戏重复`
  }
  if (dlsiteGame) {
    return `Galgame DLSite Code 与游戏 ID 为 ${dlsiteGame.unique_id} 的游戏重复`
  }
  if (bangumiGame) {
    return `Galgame Bangumi ID 与游戏 ID 为 ${bangumiGame.unique_id} 的游戏重复`
  }
  if (steamGame) {
    return `Galgame Steam ID 与游戏 ID 为 ${steamGame.unique_id} 的游戏重复`
  }

  // 编码、校验与上传都在事务外完成: 编码可达十几秒, 上传要等 S3, 不占着事务与连接
  const encodedBanner = await encodeGameBanner(banner, bannerOriginal)
  if (typeof encodedBanner === 'string') {
    return encodedBanner
  }

  const newId = await reserveGameId()
  // 封面的第一个版本, 与换封面写的是同一种版本目录
  const bannerSet = await writeGameBannerVersion(newId, encodedBanner)

  const res = await kunTx(
    'edit.create',
    async ({ tx: prisma }) => {
      await prisma.orm.public.game.create({
        id: newId,
        name,
        unique_id: galgameUniqueId,
        vndb_id: normalizedVndbId ? normalizedVndbId : null,
        vndb_relation_id: normalizedVndbRelationId
          ? normalizedVndbRelationId
          : null,
        bangumi_id: normalizedBangumiId,
        steam_id: normalizedSteamId,
        dlsite_code: normalizedDlsiteCode ? normalizedDlsiteCode : null,
        official_link: normalizeOfficialLink(officialLink),
        pv_link: normalizePvLink(pvLink),
        introduction,
        user_id: uid,
        banner: bannerSet.pointer,
        released,
        content_limit: contentLimit
      })

      // Ensure rating_stat row exists for this game
      await prisma.orm.public.game_rating_stat.create({ game_id: newId })

      if (alias.length) {
        const aliasData = alias.map((name) => ({
          name,
          game_id: newId
        }))
        await prisma.orm.public.game_alias.createAndCount(aliasData)
      }

      // 发布奖励与封面占用的当日图片计数是同一条 UPDATE
      await creditGalgamePublish(prisma, uid)

      // 事务性入队：与 game.create 原子提交，关闭崩溃丢失窗口；tags 由后续
      // processSubmittedExternalData 另行写入，它写完之后自己再入队一次
      await enqueueSearchOutbox(prisma, newId)
    },
    {
      // 封面在事务开始之前就已上传: 没有提交 (连事务没开起来也算) 时回收
      onRollback: () => recycleUncommittedGameBanner(newId, bannerSet),
      // bangumi_id / steam_id / dlsite_code / (vndb_id, vndb_relation_id) 组合及其
      // 单独形态部分唯一索引 (db/migrations/0007_patch_vndb_solo_unique.notx.sql) 兜底并发创建:
      // 预检与 game.create 之间隔着编码 (实测可达十几秒) 与上传, 两个填同一外部 ID 的请求会
      // 双双通过预检. 撞上时封面已经传完, 由上面的 onRollback 回收
      violations: {
        unique: '您填写的外部 ID 已经被其它 Galgame 使用, 请检查后重试'
      }
    }
  )

  if (typeof res === 'string') {
    return res
  }

  await invalidateUserSession(uid)

  await processSubmittedExternalData(
    newId,
    {
      vndbTags,
      vndbDevelopers,
      bangumiTags,
      bangumiDevelopers,
      steamTags,
      steamDevelopers,
      dlsiteTags,
      dlsiteCircleName: dlsiteCircleName ?? '',
      dlsiteCircleLink: dlsiteCircleLink ?? ''
    },
    // 新建的条目没有现存标签可移除, 手动标签全部是新增
    { removeTagIds: [], addTagNames: tag },
    uid
  )

  // 入库函数写完之后已自己入队 (建档事务里也入过一次), 这里只踢一次消费
  kickSearchOutboxDrain()

  if (contentLimit === 'sfw') {
    const newGameUrl = `${kunMoyuMoe.domain.main}/${galgameUniqueId}`
    void postToIndexNow(newGameUrl).catch((error) => {
      kunLog('external.request_failed', { source: 'indexnow' }, error)
    })
  }

  // id: 建档页拿它把本地选好的截图逐张传到 POST /api/game/screenshot
  return { id: newId, uniqueId: galgameUniqueId }
}
