import { or } from '@prisma/orm-postgres/orm-client'
import { prisma } from '~/prisma/index'
import { kunList } from '~/server/db/lists'
import { termAliasFilter } from '~/server/term/match'
import { aliasLookupForms } from '~/utils/term/normalize'

// 无 id 的 tag/company 建议项按名称批量解析为 id 集合,匹配语义与 basic 引擎的
// OR 条件一致(见 server/galgame/basicSearch.ts, 两边都经 server/term/match.ts)。
// 每类型合并为单条查询,避免按建议数扇出 PG 往返;返回 名称 -> id 集合 的映射供调用方按项回填。

type NameIdMap = Map<string, number[]>

// 库里的一个别名 (或母品牌) 对应哪些输入: 与查询条件同一套大小写规则 (aliasLookupForms)
const inputsByAliasForm = (inputs: readonly string[]) => {
  const map = new Map<string, string[]>()
  for (const input of inputs) {
    for (const form of aliasLookupForms(input)) {
      map.set(form, [...(map.get(form) ?? []), input])
    }
  }
  return map
}

const appendId = (map: NameIdMap, key: string, id: number) => {
  const ids = map.get(key)
  if (ids) {
    // 一行可经 name 与 alias 同时命中同一名称,去重以对齐单条查询的语义
    if (!ids.includes(id)) {
      ids.push(id)
    }
  } else {
    map.set(key, [id])
  }
}

export const resolveTagIdsByNames = async (
  names: string[]
): Promise<NameIdMap> => {
  const map: NameIdMap = new Map()
  if (names.length === 0) {
    return map
  }
  const unique = [...new Set(names)]
  const nameSet = new Set(unique)
  const byAlias = inputsByAliasForm(unique)

  const tags = await prisma.orm.public.game_tag
    .where((tag) => or(tag.name.in(unique), termAliasFilter(tag.alias, unique)))
    .select('id', 'name', 'alias')
    .all()

  for (const tag of tags) {
    if (nameSet.has(tag.name)) {
      appendId(map, tag.name, tag.id)
    }
    for (const alias of kunList(tag.alias)) {
      for (const input of byAlias.get(alias) ?? []) {
        appendId(map, input, tag.id)
      }
    }
  }

  return map
}

export const resolveCompanyIdsByNames = async (
  names: string[]
): Promise<NameIdMap> => {
  const map: NameIdMap = new Map()
  if (names.length === 0) {
    return map
  }
  const unique = [...new Set(names)]
  const nameSet = new Set(unique)
  const byAlias = inputsByAliasForm(unique)

  const companies = await prisma.orm.public.game_company
    .where((company) =>
      or(
        company.name.in(unique),
        termAliasFilter(company.alias, unique),
        termAliasFilter(company.parent_brand, unique)
      )
    )
    .select('id', 'name', 'alias', 'parent_brand')
    .all()

  for (const company of companies) {
    if (nameSet.has(company.name)) {
      appendId(map, company.name, company.id)
    }
    for (const alias of [
      ...kunList(company.alias),
      ...kunList(company.parent_brand)
    ]) {
      for (const input of byAlias.get(alias) ?? []) {
        appendId(map, input, company.id)
      }
    }
  }

  return map
}
