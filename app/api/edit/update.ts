import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { kunExisting } from '~/server/db/rows'
import { kunTx } from '~/server/db/tx'
import { gameUpdateSchema } from '~/validations/edit'
import { invalidateGameContentCache } from '~/server/game/cache'
import { processSubmittedExternalData } from './processExternalData'
import {
  enqueueSearchOutbox,
  kickSearchOutboxDrain
} from '~/server/search/sync'
import {
  GALGAME_EDIT_SELECT,
  galgameEditFieldsFromRow,
  galgameEditFingerprint,
  normalizeGalgameEditInput,
  normalizeGalgameExternalIds
} from './_editFields'

export const updateGalgame = async (
  input: z.infer<typeof gameUpdateSchema>,
  uid: number
) => {
  const {
    vndbId: normalizedVndbId,
    vndbRelationId: normalizedVndbRelationId,
    bangumiId: normalizedBangumiId,
    steamId: normalizedSteamId,
    dlsiteCode: normalizedDlsiteCode
  } = normalizeGalgameExternalIds(input)

  // 存在性检查与四条外部 ID 预检互不依赖, 并行发出 (与 create.ts 同形态); 并发
  // 兜底靠唯一索引 + 下方事务的唯一约束文案, 预检只负责给出可读的业务错误
  const [game, vndbGame, dlsiteGame, bangumiGame, steamGame] =
    await Promise.all([
      prisma.orm.public.game
        .where({ id: input.id })
        .select('unique_id')
        .first(),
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
            .select('id', 'unique_id')
            .first()
        : null,
      normalizedDlsiteCode
        ? prisma.orm.public.game
            .where({ dlsite_code: normalizedDlsiteCode })
            .select('id', 'unique_id')
            .first()
        : null,
      normalizedBangumiId !== null
        ? prisma.orm.public.game
            .where({ bangumi_id: normalizedBangumiId })
            .select('id', 'unique_id')
            .first()
        : null,
      normalizedSteamId !== null
        ? prisma.orm.public.game
            .where({ steam_id: normalizedSteamId })
            .select('id', 'unique_id')
            .first()
        : null
    ])
  if (!game) {
    return '该 ID 下未找到对应 Galgame'
  }
  // 占用方是自身时不算重复 (编辑不改外部 ID 的常态)
  if (vndbGame && vndbGame.id !== input.id) {
    if (normalizedVndbId && normalizedVndbRelationId) {
      return `Galgame VNDB ID 与 Relation ID 的组合与游戏 ID 为 ${vndbGame.unique_id} 的游戏重复`
    }
    return normalizedVndbId
      ? `Galgame VNDB ID 与游戏 ID 为 ${vndbGame.unique_id} 的游戏重复`
      : `Galgame VNDB Relation ID 与游戏 ID 为 ${vndbGame.unique_id} 的游戏重复`
  }
  if (dlsiteGame && dlsiteGame.id !== input.id) {
    return `Galgame DLSite Code 与游戏 ID 为 ${dlsiteGame.unique_id} 的游戏重复`
  }
  if (bangumiGame && bangumiGame.id !== input.id) {
    return `Galgame Bangumi ID 与游戏 ID 为 ${bangumiGame.unique_id} 的游戏重复`
  }
  if (steamGame && steamGame.id !== input.id) {
    return `Galgame Steam ID 与游戏 ID 为 ${steamGame.unique_id} 的游戏重复`
  }

  const {
    id,
    dlsiteCircleName,
    dlsiteCircleLink,
    vndbTags,
    vndbDevelopers,
    bangumiTags,
    bangumiDevelopers,
    steamTags,
    steamDevelopers,
    dlsiteTags,
    removeTagIds,
    addTagNames,
    baseFingerprint
  } = input

  // game 字段、别名与写出箱入队在同一个事务里提交: 别名整份替换不再另开事务, 冲突或撞
  // 唯一索引时两者一起回滚
  const updateResult = await kunTx(
    'edit.update',
    async ({ tx, fail }) => {
      // 先锁 game 行再读: 当前值要在锁下读到才作数, 否则另一次保存可以夹在读与写之间。
      // 别名只在这把锁下整份替换, 锁序固定为 game 行 → game_alias。
      // 用 FOR UPDATE, 不用内容命令锁 game 行的 FOR NO KEY UPDATE: 外部 ID 是唯一索引列,
      // 改到它们的 UPDATE 本来就要取 FOR UPDATE 级的行锁。先拿较弱的锁、读完再升级的话,
      // 夹在中间经外键取到 FOR KEY SHARE 的子表插入 (回复评论、发资源、收藏) 接着要等我们
      // 才能更新计数, 我们升级锁又要等它, 互等。一步到位则只是让对方等到本事务结束
      await tx.orm.public.game.where({ id }).select('id').forUpdate().first()
      const stored = await tx.orm.public.game
        .where({ id })
        .with(GALGAME_EDIT_SELECT)
        .first()
      if (!stored) {
        return fail('该 ID 下未找到对应 Galgame')
      }

      const storedFields = galgameEditFieldsFromRow(stored)
      const next = normalizeGalgameEditInput({
        ...input,
        // released 缺省即不动, 以库里的值参与比较
        released: input.released ?? storedFields.released,
        // officialLink 同理: 不认识这个字段的旧页面提交的请求体里没有它, 不能当成「清空」
        officialLink: input.officialLink ?? storedFields.officialLink ?? '',
        pvLink: input.pvLink ?? storedFields.pvLink ?? ''
      })
      // 库里的值既不是表单打开时读到的那一份, 也不是这次要写的那一份: 期间被改过, 照写
      // 会把那次修改悄悄盖掉。文案不说「被他人」: 改它的也可能是提交者自己 (另一个页签、
      // 保存之后又后退回到旧表单)。等于这次要写的那一份时放行: 那是上一次提交的主事务已落库、
      // 后面的标签步骤失败之后的重试, 拦下它用户就只能看到冲突提示。标签差量可交换, 不进指纹
      const current = galgameEditFingerprint(storedFields)
      if (
        current !== baseFingerprint &&
        current !== galgameEditFingerprint(next)
      ) {
        return fail(
          '该游戏在您打开编辑页之后已被修改, 请先复制您的修改, 再刷新页面'
        )
      }

      kunExisting(
        await tx.orm.public.game.where({ id }).select('id').updateFirst({
          name: next.name,
          vndb_id: next.vndbId,
          vndb_relation_id: next.vndbRelationId,
          bangumi_id: next.bangumiId,
          steam_id: next.steamId,
          dlsite_code: next.dlsiteCode,
          official_link: next.officialLink,
          pv_link: next.pvLink,
          introduction: next.introduction,
          content_limit: next.contentLimit,
          released: next.released
        })
      )

      await tx.orm.public.game_alias.where({ game_id: id }).deleteAndCount()
      // 批内去重已由 normalizeGalgameEditInput 做掉; game_alias 无 (game_id, name) 唯一约束
      await tx.orm.public.game_alias.createAndCount(
        next.alias.map((name) => ({ name, game_id: id }))
      )

      // 事务性入队：game 字段更新与写出箱入队原子提交，关闭崩溃丢失窗口
      await enqueueSearchOutbox(tx, id)
    },
    {
      // bangumi_id / steam_id / dlsite_code / (vndb_id, vndb_relation_id) 组合及其
      // 单独形态部分唯一索引 (db/migrations/0007_patch_vndb_solo_unique.notx.sql) 兜底并发编辑:
      // 预检与 game.update 之间两个填同一外部 ID 的请求会双双通过预检.
      // 撞索引时事务回滚, 以这句文案作为结果
      violations: {
        unique: '您填写的外部 ID 已经被其它 Galgame 使用, 请检查后重试'
      }
    }
  )

  if (typeof updateResult === 'string') {
    return updateResult
  }

  await processSubmittedExternalData(
    id,
    {
      vndbTags: vndbTags ?? [],
      vndbDevelopers: vndbDevelopers ?? [],
      bangumiTags: bangumiTags ?? [],
      bangumiDevelopers: bangumiDevelopers ?? [],
      steamTags: steamTags ?? [],
      steamDevelopers: steamDevelopers ?? [],
      dlsiteTags: dlsiteTags ?? [],
      dlsiteCircleName: dlsiteCircleName ?? '',
      dlsiteCircleLink: dlsiteCircleLink ?? ''
    },
    { removeTagIds, addTagNames },
    uid
  )

  // 入库函数写完之后已自己入队 (编辑事务里也入过一次), 这里只踢一次消费
  kickSearchOutboxDrain()

  try {
    await invalidateGameContentCache(game.unique_id)
  } catch {
    // 缓存失效失败不影响编辑结果
  }

  return {}
}
