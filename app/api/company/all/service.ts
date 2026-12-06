import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getCompanySchema } from '~/validations/company'
import {
  companyListCache,
  getCompanyListCacheKey
} from '~/server/company/cache'
import { kunPageSlice } from '~/server/db/offsetPage'
export const getCompany = async (input: z.infer<typeof getCompanySchema>) => {
  return companyListCache.getOrLoad(getCompanyListCacheKey(input), async () => {
    const [companies, total] = await Promise.all([
      prisma.patch_company.findMany({
        ...kunPageSlice(input, [{ count: 'desc' }, { id: 'desc' }]),
        select: {
          id: true,
          name: true,
          count: true,
          alias: true
        }
      }),
      prisma.patch_company.count()
    ])

    return { companies, total }
  })
}
