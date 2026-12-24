import * as z from 'zod'
import { and, or } from '@prisma/orm-postgres/orm-client'
import { kunRoute } from '~/app/api/utils/kunRoute'
import { prisma } from '~/prisma/index'
import { exactPattern } from '~/server/db/likePattern'
import { duplicateSchema } from '~/validations/edit'
import { INT4_MAX, INT4_MIN } from '~/constants/db-limits'
import type { KunFilter } from '~/prisma/builder'

// 超出 int4 的值在 game 表里必然不存在, 原样交给数据库会报 22003 冒泡成 500,
// 跳过该条件既安全又不会漏判. 与 create / update 不同, 查重是用户输入即触发的只读
// 探测, 静默跳过比报错合适 —— 真正的提示由提交时的 gameCreateSchema 范围校验给出.
// NaN / 小数 / ±Infinity 一并落到 undefined, 与原先 `if (bangumiId)` 的 falsy 跳过
// 行为一致. 上下界都必须判: duplicateQueryField(10) 的 max(10) 挡不住指数记法,
// `-9e9` 仅 4 字符就解析为低于 int4 下界的整数 -9000000000
const toSearchableInt = (value?: string) => {
  const parsed = value ? Number(value) : undefined
  return parsed !== undefined &&
    Number.isInteger(parsed) &&
    parsed >= INT4_MIN &&
    parsed <= INT4_MAX
    ? parsed
    : undefined
}

const duplicate = async (input: z.infer<typeof duplicateSchema>) => {
  const vndbId = input.vndbId?.toLowerCase()
  const vndbRelationId = input.vndbRelationId?.toLowerCase()
  const bangumiId = toSearchableInt(input.bangumiId)
  const steamId = toSearchableInt(input.steamId)
  const dlsiteCode = input.dlsiteCode?.toUpperCase()
  const title = input.title
  const excludeId = toSearchableInt(input.excludeId)

  const matchers: KunFilter<'game'>[] = []

  const hasCompositeVndbKey = Boolean(vndbId && vndbRelationId)

  if (vndbId && vndbRelationId) {
    matchers.push((game) =>
      and(game.vndb_id.eq(vndbId), game.vndb_relation_id.eq(vndbRelationId))
    )
  }

  if (vndbId && !hasCompositeVndbKey) {
    matchers.push((game) => game.vndb_id.eq(vndbId))
  }

  if (vndbRelationId && !hasCompositeVndbKey) {
    matchers.push((game) => game.vndb_relation_id.eq(vndbRelationId))
  }

  if (bangumiId) {
    matchers.push((game) => game.bangumi_id.eq(bangumiId))
  }

  if (steamId) {
    matchers.push((game) => game.steam_id.eq(steamId))
  }

  if (dlsiteCode) {
    matchers.push((game) => game.dlsite_code.eq(dlsiteCode))
  }

  if (title) {
    const sameName = exactPattern(title)
    matchers.push((game) => game.name.ilike(sameName))
    matchers.push((game) =>
      game.alias.some((alias) => alias.name.ilike(sameName))
    )
  }

  if (!matchers.length) {
    return {}
  }

  const game = await prisma.orm.public.game
    .where((game) => or(...matchers.map((matches) => matches(game))))
    .where((game) => (excludeId ? game.id.neq(excludeId) : and()))
    .select('unique_id')
    .first()

  if (game?.unique_id) {
    return { uniqueId: game.unique_id }
  }

  return {}
}

export const GET = kunRoute.get({
  auth: 'public',
  input: duplicateSchema,
  handler: ({ input }) => duplicate(input)
})
