import { or } from '@prisma/orm-postgres/orm-client'
import { listHasSome } from '~/server/db/lists'
import { aliasLookupFormsOf } from '~/utils/term/normalize'
import type { KunFields, KunFilter } from '~/prisma/builder'

// 读侧 (检索、联想、按名字筛选) 按别名比较的条件。大小写规则只随 aliasLookupForms, 不在
// 调用点各写 listHas(tag.alias, q)。写侧的身份解析在 ./identity.ts

// 别名 (或会社的母品牌) 与输入之一相同
export const termAliasFilter = (
  list: KunFields<'game_tag'>['alias'],
  inputs: string | readonly string[]
) =>
  listHasSome(
    list,
    aliasLookupFormsOf(typeof inputs === 'string' ? [inputs] : inputs)
  )

// 按名字筛选标签: 名字精确相同, 或别名相同
export const tagNameMatchWhere =
  (input: string): KunFilter<'game_tag'> =>
  (tag) =>
    or(tag.name.eq(input), termAliasFilter(tag.alias, input))

// 按名字筛选会社: 另认母品牌。这是检索的召回语义, 写侧把名字解析到会社时不认母品牌
export const companyNameMatchWhere =
  (input: string): KunFilter<'game_company'> =>
  (company) =>
    or(
      company.name.eq(input),
      termAliasFilter(company.alias, input),
      termAliasFilter(company.parent_brand, input)
    )
