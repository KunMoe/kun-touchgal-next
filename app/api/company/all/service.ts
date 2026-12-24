import * as z from 'zod'
import { prisma } from '~/prisma/index'
import { getCompanySchema } from '~/validations/company'
import {
  companyListCache,
  getCompanyListCacheKey,
  isSharedCompanyListQuery
} from '~/server/company/cache'
import { kunPageSlice } from '~/server/db/offsetPage'
import { kunCount } from '~/server/db/rows'
import { toTermItem } from '~/server/term/item'

export const getCompany = async (input: z.infer<typeof getCompanySchema>) => {
  const load = async () => {
    const [companies, total] = await Promise.all([
      prisma.orm.public.game_company
        .select('id', 'name', 'count', 'alias')
        .with(kunPageSlice(input, [{ count: 'desc' }, { id: 'desc' }]))
        .all(),
      kunCount(prisma.orm.public.game_company)
    ])

    return { companies: companies.map(toTermItem), total }
  }

  // 界面不会发的页码与每页条数不进共享缓存: 进了键就由客户端决定键的数量
  if (!isSharedCompanyListQuery(input)) {
    return companyListCache.bypass(load)
  }
  return companyListCache.getOrLoad(getCompanyListCacheKey(input), load)
}
