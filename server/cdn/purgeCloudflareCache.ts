import { kunLog } from '~/lib/log.server'
import { kunOutboundFetch } from '~/lib/http/kunOutboundFetch'

const CF_PURGE_TIMEOUT_MS = 5000

// 一次请求最多带这么多个地址 (Free / Pro / Business 套餐的上限)
export const CF_PURGE_MAX_FILES = 100

interface PurgeResponse {
  success?: boolean
  errors?: { code?: number }[]
}

export const purgeCloudflareCache = async (files: string[]) => {
  const res = await kunOutboundFetch(
    `https://api.cloudflare.com/client/v4/zones/${process.env.KUN_CF_CACHE_ZONE_ID}/purge_cache`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.KUN_CF_CACHE_PURGE_API_TOKEN}`
      },
      // 按地址精确匹配缓存, 只认百分号编码之后的写法。资源文件名里有中日文, 这里编码成浏览器
      // 请求它时的样子
      body: JSON.stringify({ files: files.map((file) => new URL(file).href) }),
      timeoutMs: CF_PURGE_TIMEOUT_MS
    }
  )

  // 有地址没被接受时照样回 200, 只在应答体的 success 里说明
  const body = (await res.json().catch(() => null)) as PurgeResponse | null
  if (!res.ok || !body?.success) {
    kunLog('cdn.purge_failed', {
      status: res.status,
      files: files.length,
      codes: body?.errors?.map(({ code }) => code).join(',')
    })
  }

  return { status: res.status }
}
