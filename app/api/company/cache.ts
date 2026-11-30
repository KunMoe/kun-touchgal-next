import { createHash } from 'crypto'
import { COMPANY_LIST_CACHE_DURATION } from '~/config/cache'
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
