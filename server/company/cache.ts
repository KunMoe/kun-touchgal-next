import { createHash } from 'crypto'
import {
  TAG_COMPANY_LIST_CACHE_MAX_PAGE,
  COMPANY_LIST_CACHE_DURATION
} from '~/config/cache'
import { TAG_COMPANY_LIST_PAGE_SIZE } from '~/utils/galgameFilter'
import { createKunJsonCache } from '~/server/cache/jsonCache'
import {
  bumpKunVersions,
  KUN_PERSISTENT_VERSION,
  kunVersionScope,
  readKunVersion
} from '~/server/cache/versionScope'
import type { Company } from '~/types/api/company'

const COMPANY_LIST_CACHE_KEY_PREFIX = 'company:list'
const COMPANY_LIST_VERSION = kunVersionScope(
  'company:list:version',
  KUN_PERSISTENT_VERSION
)

interface CompanyListCacheInput {
  page: number
  limit: number
}

export interface CompanyListResponse {
  companies: Company[]
  total: number
}

export const companyListCache = createKunJsonCache<CompanyListResponse>({
  namespace: 'company:list',
  ttlSeconds: COMPANY_LIST_CACHE_DURATION,
  singleflight: false
})

// 页码与每页条数由客户端任取, 只有界面会发的查询进共享缓存, 其余直连回源 (P03-03)
export const isSharedCompanyListQuery = ({
  page,
  limit
}: CompanyListCacheInput) =>
  page <= TAG_COMPANY_LIST_CACHE_MAX_PAGE &&
  limit === TAG_COMPANY_LIST_PAGE_SIZE

export const invalidateCompanyListCache = () =>
  bumpKunVersions([COMPANY_LIST_VERSION])

export const getCompanyListCacheKey = async (input: CompanyListCacheInput) => {
  const version = await readKunVersion(COMPANY_LIST_VERSION)
  if (version === null) {
    return null
  }

  const parts = [version, String(input.page), String(input.limit)].join('|')
  const hash = createHash('sha1').update(parts).digest('hex').slice(0, 16)
  return `${COMPANY_LIST_CACHE_KEY_PREFIX}:${hash}`
}
