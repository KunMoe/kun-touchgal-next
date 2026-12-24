import * as z from 'zod'
import { kunModels } from '~/prisma/builder'
import { prisma } from '~/prisma'
import { kunList } from '~/server/db/lists'
import { toTermItem } from '~/server/term/item'
import { getCompanyByIdSchema } from '~/validations/company'
import { toKunIsoDate } from '~/utils/isoDate'
import type { CompanyDetail } from '~/types/api/company'
import type { KunRowOf } from '~/prisma/builder'

export const companyDetailSelect = kunModels.game_company.fragment(
  (companies) =>
    companies
      .select(
        'id',
        'name',
        'count',
        'alias',
        'introduction',
        'primary_language',
        'official_website',
        'parent_brand',
        'created'
      )
      .include('user', (user) => user.select('id', 'name', 'avatar'))
)

type CompanyDetailRow = KunRowOf<typeof companyDetailSelect>

export const toCompanyDetail = (row: CompanyDetailRow): CompanyDetail => ({
  ...toTermItem(row),
  introduction: row.introduction,
  primary_language: kunList(row.primary_language),
  official_website: kunList(row.official_website),
  parent_brand: kunList(row.parent_brand),
  created: toKunIsoDate(row.created),
  user: row.user
})

// 会社不存在时返回 null: 文案在路由边界产生, 页面读取器调 notFound
export const getCompanyById = async (
  input: z.infer<typeof getCompanyByIdSchema>
): Promise<CompanyDetail | null> => {
  const { companyId } = input

  const row = await prisma.orm.public.game_company
    .where({ id: companyId })
    .with(companyDetailSelect)
    .first()

  return row ? toCompanyDetail(row) : null
}
