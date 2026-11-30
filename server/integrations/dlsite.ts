import * as z from 'zod'
import { parseCommaSeparatedStringArray } from '~/utils/normalizeStringArray'
import { requestIntegrationJson } from './core'
import type { DlsiteSnapshot } from '~/constants/externalSource'

// DLsite (经自建的 dlapi 代理) 的唯一客户端 (T56): 编辑页抓取与会社抓取共用。
// 代理对不存在的作品回 404 加错误码 DLSITE_PRODUCT_NOT_FOUND; 不带这个错误码的 404 (代理换了路由之类)
// 按地址或凭据问题报, 不当「没有」

const DLSITE_API = 'https://dlapi.arnebiae.com/api/dlsite'

// 应答必须带 data: 缺了是形状不符 (原先被当成「未找到」)
const dlsiteResponseSchema = z.looseObject({
  data: z.looseObject({
    title_default: z.string().nullish(),
    title_jp: z.string().nullish(),
    title_en: z.string().nullish(),
    release_date: z.string().nullish(),
    // 一个字符串, 标签之间用半角或全角逗号隔开
    tags: z.string().nullish(),
    circle_name: z.string().nullish(),
    circle_link: z.string().nullish()
  })
})

export const getDlsiteSnapshot = async (
  code: string
): Promise<DlsiteSnapshot | null> => {
  const normalized = code.trim().toUpperCase()
  const body = await requestIntegrationJson({
    source: 'dlsite',
    ref: normalized,
    url: `${DLSITE_API}?code=${encodeURIComponent(normalized)}`,
    schema: dlsiteResponseSchema,
    notFoundStatuses: [404],
    notFoundBody: z.looseObject({
      error: z.literal('DLSITE_PRODUCT_NOT_FOUND')
    })
  })
  if (!body) {
    return null
  }

  const { data } = body
  // 社团就是这部作品的会社, 社团页链接作官网
  const circleName = data.circle_name?.trim() ?? ''
  const circleLink = data.circle_link?.trim() ?? ''
  return {
    titleDefault: data.title_default?.trim() ?? '',
    titleJp: data.title_jp?.trim() ?? '',
    titleEn: data.title_en?.trim() ?? '',
    released: data.release_date ?? '',
    tags: parseCommaSeparatedStringArray(data.tags ?? ''),
    developers: circleName
      ? [{ name: circleName, ...(circleLink ? { website: circleLink } : {}) }]
      : []
  }
}
