import crypto from 'crypto'
import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunLog } from '~/lib/log.server'
import { kunTx } from '~/server/db/tx'
import { creditGalgamePublish } from '~/server/points/account'
import { encodePatchBanner } from './_upload'
import {
  recycleUncommittedPatchBanner,
  writePatchBannerVersion
} from '~/server/storage/patchBanner'
import { patchCreateSchema } from '~/validations/edit'
import { kunMoyuMoe } from '~/config/moyu-moe'
import { postToIndexNow } from './_postToIndexNow'
import { processSubmittedExternalData } from './processExternalData'
import {
  normalizeGalgameExternalIds,
  normalizeOfficialLink
} from './_editFields'
import { invalidateUserSession } from '~/server/auth/sessionCache'
import {
  enqueueSearchOutbox,
  kickSearchOutboxDrain
} from '~/server/search/sync'

// 事务之外先取好 patch 的 id: 封面的 S3 key 带着它, 上传就能排在事务之前。与 patch.create 走同一个
// 序列, 不会与别的建档撞号; 之后没建成的话这个号作废 (回滚本来也不退号)。
// 两个序列名都认: 表从 patch 改名为 game 之后, 旧表名只剩一个兼容视图, 视图上的
// pg_get_serial_sequence 返回 NULL, 回滚到这一版时会取到空号
const reservePatchId = async () => {
  const [{ id }] = await prisma.$queryRaw<{ id: number }[]>`
    SELECT nextval(COALESCE(to_regclass('game_id_seq'), to_regclass('patch_id_seq')))::int AS id`
  return id
}

type CreateGalgameInput = Omit<
  z.infer<typeof patchCreateSchema>,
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
    officialLink
  } = input

  const galgameUniqueId = crypto.randomBytes(4).toString('hex')

  const {
    vndbId: normalizedVndbId,
    vndbRelationId: normalizedVndbRelationId,
    bangumiId: normalizedBangumiId,
    steamId: normalizedSteamId,
    dlsiteCode: normalizedDlsiteCode
  } = normalizeGalgameExternalIds(input)
  const [vndbPatch, dlsitePatch, bangumiPatch, steamPatch] = await Promise.all([
    // 查询与即将写入的 (vndb_id, vndb_relation_id) 形态完全一致的行(空值按 null
    // 匹配): 单独 vndb_id / 单独 relation_id 也不允许重复, 但同 vndb_id 不同
    // relation 的共存不受影响. 并发兜底除组合唯一索引外还有两个 schema 无法声明的
    // 部分唯一索引, 见 db/migrations/0007_patch_vndb_solo_unique.notx.sql
    normalizedVndbId || normalizedVndbRelationId
      ? prisma.patch.findFirst({
          where: {
            vndb_id: normalizedVndbId ? normalizedVndbId : null,
            vndb_relation_id: normalizedVndbRelationId
              ? normalizedVndbRelationId
              : null
          },
          select: { unique_id: true }
        })
      : null,
    normalizedDlsiteCode
      ? prisma.patch.findFirst({
          where: { dlsite_code: normalizedDlsiteCode },
          select: { unique_id: true }
        })
      : null,
    normalizedBangumiId !== null
      ? prisma.patch.findFirst({
          where: { bangumi_id: normalizedBangumiId },
          select: { unique_id: true }
        })
      : null,
    normalizedSteamId !== null
      ? prisma.patch.findFirst({
          where: { steam_id: normalizedSteamId },
          select: { unique_id: true }
        })
      : null
  ])

  if (vndbPatch) {
    if (normalizedVndbId && normalizedVndbRelationId) {
      return `Galgame VNDB ID 与 Relation ID 的组合与游戏 ID 为 ${vndbPatch.unique_id} 的游戏重复`
    }
    return normalizedVndbId
      ? `Galgame VNDB ID 与游戏 ID 为 ${vndbPatch.unique_id} 的游戏重复`
      : `Galgame VNDB Relation ID 与游戏 ID 为 ${vndbPatch.unique_id} 的游戏重复`
  }
  if (dlsitePatch) {
    return `Galgame DLSite Code 与游戏 ID 为 ${dlsitePatch.unique_id} 的游戏重复`
  }
  if (bangumiPatch) {
    return `Galgame Bangumi ID 与游戏 ID 为 ${bangumiPatch.unique_id} 的游戏重复`
  }
  if (steamPatch) {
    return `Galgame Steam ID 与游戏 ID 为 ${steamPatch.unique_id} 的游戏重复`
  }

  // 编码、校验与上传都在事务外完成: 编码可达十几秒, 上传要等 S3, 不占着事务与连接
  const encodedBanner = await encodePatchBanner(banner, bannerOriginal)
  if (typeof encodedBanner === 'string') {
    return encodedBanner
  }

  const newId = await reservePatchId()
  // 封面的第一个版本, 与换封面写的是同一种版本目录
  const bannerSet = await writePatchBannerVersion(newId, encodedBanner)

  const res = await kunTx(
    'edit.create',
    async ({ tx: prisma }) => {
      await prisma.patch.create({
        data: {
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
          introduction,
          user_id: uid,
          banner: bannerSet.pointer,
          released,
          content_limit: contentLimit
        }
      })

      // Ensure rating_stat row exists for this patch
      await prisma.patch_rating_stat.create({
        data: { patch_id: newId }
      })

      if (alias.length) {
        const aliasData = alias.map((name) => ({
          name,
          patch_id: newId
        }))
        await prisma.patch_alias.createMany({
          data: aliasData,
          skipDuplicates: true
        })
      }

      // 发布奖励与封面占用的当日图片计数是同一条 UPDATE
      await creditGalgamePublish(prisma, uid)

      // 事务性入队：与 patch.create 原子提交，关闭崩溃丢失窗口；tags 由后续
      // processSubmittedExternalData 另行写入，它写完之后自己再入队一次
      await enqueueSearchOutbox(prisma, newId)
    },
    {
      // 封面在事务开始之前就已上传: 没有提交 (连事务没开起来也算) 时回收
      onRollback: () => recycleUncommittedPatchBanner(newId, bannerSet),
      // bangumi_id / steam_id / dlsite_code / (vndb_id, vndb_relation_id) 组合及其
      // 单独形态部分唯一索引 (db/migrations/0007_patch_vndb_solo_unique.notx.sql) 兜底并发创建:
      // 预检与 patch.create 之间隔着编码 (实测可达十几秒) 与上传, 两个填同一外部 ID 的请求会
      // 双双通过预检. 撞上时封面已经传完, 由上面的 onRollback 回收
      violations: {
        P2002: '您填写的外部 ID 已经被其它 Galgame 使用, 请检查后重试'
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
    const newPatchUrl = `${kunMoyuMoe.domain.main}/${galgameUniqueId}`
    void postToIndexNow(newPatchUrl).catch((error) => {
      kunLog('external.request_failed', { source: 'indexnow' }, error)
    })
  }

  return { uniqueId: galgameUniqueId }
}
