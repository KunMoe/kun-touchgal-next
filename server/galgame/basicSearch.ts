import { and, not, or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { containsPattern } from '~/server/db/likePattern'
import { GalgameCardSelectField, toGalgameCard } from '~/constants/api/select'
import { companyNameMatchWhere, tagNameMatchWhere } from '~/server/term/match'
import {
  buildGalgameDateFilter,
  buildGalgameOrderBy,
  buildGalgameWhere
} from '~/server/galgame/galgameQuery'
import {
  toGameWhere,
  type GameVisibility
} from '~/server/viewer/gameVisibility'
import type { GalgameListResponse } from '~/app/api/utils/galgameListCache'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import type { KunFields } from '~/prisma/builder'
import type {
  GalgameKeywordSearchSpec,
  GalgameSuggestionRef
} from '~/server/galgame/search'

// 关键词搜索的 basic 引擎: Meilisearch 未启用时的唯一实现, 启用时是它出故障后的降级。
// 它与 Meilisearch 不等价, 也不打算做成等价 (响应里的 engine 字段标明用的是哪一个):
// - 关键词是 ILIKE 子串匹配: 不分词、不容错、不处理停用词; 多个关键词取交集
// - 严格按所选排序, 不会算相关度 (选了「相关度」时按收藏量从多到少), 也没有相关度阈值
// - 关键词恒匹配标题与外部 ID, 简介 / 别名 / 标签名按检索选项; 不匹配会社名
// - 外部 ID (vndb / dlsite) 是区分大小写的整串相等
// - 一条都没搜到时不按读音重查 (读音键只在索引里, 见 server/search/pinyin.ts)
// - 简介匹配的是库里的 markdown 原文, 不是渲染后的文字

type GameFields = KunFields<'game'>
type SearchIn = GalgameKeywordSearchSpec['searchIn']

const keywordIncluded = (
  game: GameFields,
  keyword: string,
  searchIn: SearchIn
) => {
  const pattern = containsPattern(keyword)
  return or(
    game.name.ilike(pattern),
    game.vndb_id.eq(keyword),
    game.vndb_relation_id.eq(keyword),
    game.dlsite_code.eq(keyword),
    ...(searchIn.introduction ? [game.introduction.ilike(pattern)] : []),
    ...(searchIn.alias
      ? [game.alias.some((alias) => alias.name.ilike(pattern))]
      : []),
    ...(searchIn.tag
      ? [
          game.tag.some((link) =>
            link.tag.some((tag) => tag.name.ilike(pattern))
          )
        ]
      : [])
  )
}

const keywordExcluded = (
  game: GameFields,
  keyword: string,
  searchIn: SearchIn
) => {
  const pattern = containsPattern(keyword)
  return and(
    not(game.name.ilike(pattern)),
    // 外部 ID 可空: NULL <> 值 的结果是 NULL, 没有这个 ID 的作品要单独放行
    or(game.vndb_id.isNull(), game.vndb_id.neq(keyword)),
    or(game.vndb_relation_id.isNull(), game.vndb_relation_id.neq(keyword)),
    or(game.dlsite_code.isNull(), game.dlsite_code.neq(keyword)),
    ...(searchIn.introduction ? [not(game.introduction.ilike(pattern))] : []),
    ...(searchIn.alias
      ? [game.alias.none((alias) => alias.name.ilike(pattern))]
      : []),
    ...(searchIn.tag
      ? [
          game.tag.none((link) =>
            link.tag.some((tag) => tag.name.ilike(pattern))
          )
        ]
      : [])
  )
}

// 带 id 的建议项按 id 匹配; 不带 id 的按名称, 名称也认别名 (会社另认母品牌)
const hasTag = (game: GameFields, tag: GalgameSuggestionRef) => {
  const { id, name } = tag
  return game.tag.some((link) =>
    typeof id === 'number'
      ? link.tag_id.eq(id)
      : link.tag.some(tagNameMatchWhere(name))
  )
}

const hasCompany = (game: GameFields, company: GalgameSuggestionRef) => {
  const { id, name } = company
  return game.company.some((link) =>
    typeof id === 'number'
      ? link.company_id.eq(id)
      : link.company.some(companyNameMatchWhere(name))
  )
}

export const basicKeywordSearch = async (
  spec: GalgameKeywordSearchSpec,
  visibility: GameVisibility
): Promise<GalgameListResponse> => {
  const { include, exclude, searchIn, filter, sort } = spec

  const orderBy =
    sort === 'relevance'
      ? buildGalgameOrderBy('favorite', 'desc')
      : buildGalgameOrderBy(sort.field, sort.order)

  const matched = prisma.orm.public.game
    .where((game) =>
      and(
        ...include.keywords.map((keyword) =>
          keywordIncluded(game, keyword, searchIn)
        ),
        ...include.tags.map((tag) => hasTag(game, tag)),
        ...include.companies.map((company) => hasCompany(game, company)),
        ...exclude.keywords.map((keyword) =>
          keywordExcluded(game, keyword, searchIn)
        ),
        ...exclude.tags.map((tag) => not(hasTag(game, tag))),
        ...exclude.companies.map((company) => not(hasCompany(game, company)))
      )
    )
    .where(buildGalgameDateFilter(filter.years, filter.months))
    .where(
      buildGalgameWhere({
        selectedType: filter.type,
        selectedLanguage: filter.language,
        selectedPlatform: filter.platform,
        minRatingCount: filter.minRatingCount,
        visibilityWhere: toGameWhere(visibility)
      })
    )

  const [data, total] = await Promise.all([
    matched
      .with(GalgameCardSelectField)
      .with(kunPageSlice(spec, orderBy))
      .all(),
    kunCount(matched)
  ])

  return { galgames: data.map(toGalgameCard), total }
}
