import * as z from 'zod'
import { prisma } from '~/prisma'
import { getCompanyByIdSchema } from '~/validations/company'
import { toKunIsoDate } from '~/utils/isoDate'
import type { Prisma } from '~/prisma/generated/prisma/client'
import type { CompanyDetail } from '~/types/api/company'

export const companyDetailSelect = {
  id: true,
  name: true,
  count: true,
  alias: true,
  introduction: true,
  primary_language: true,
  official_website: true,
  parent_brand: true,
  created: true,
  user: {
    select: {
      id: true,
      name: true,
      avatar: true
    }
  }
} satisfies Prisma.patch_companySelect

type CompanyDetailRow = Prisma.patch_companyGetPayload<{
  select: typeof companyDetailSelect
}>

export const toCompanyDetail = (row: CompanyDetailRow): CompanyDetail => ({
  id: row.id,
  name: row.name,
  count: row.count,
  alias: row.alias,
  introduction: row.introduction,
  primary_language: row.primary_language,
  official_website: row.official_website,
  parent_brand: row.parent_brand,
  created: toKunIsoDate(row.created),
  user: row.user
})

// 会社不存在时返回 null: 文案在路由边界产生, 页面读取器调 notFound
export const getCompanyById = async (
  input: z.infer<typeof getCompanyByIdSchema>
): Promise<CompanyDetail | null> => {
  const { companyId } = input

  const row = await prisma.patch_company.findUnique({
    where: { id: companyId },
    select: companyDetailSelect
  })

  return row ? toCompanyDetail(row) : null
}
