import { MOYU_PATCH_RESOURCE_CACHE_DURATION } from '~/config/cache'
import { getKv, setKv } from '~/lib/redis'
import { kunLog } from '~/lib/log.server'
import { kunOutboundFetch } from '~/lib/http/kunOutboundFetch'
import { prisma } from '~/prisma'
import { kunAbuseGate } from '~/server/abuse/budget'
import { KUN_MARKDOWN_PROFILES } from '~/app/api/utils/render/profiles'
import {
  KUN_EMPTY_SAFE_HTML,
  renderKunMarkdown
} from '~/app/api/utils/render/renderKunMarkdown'
import { sliceCodePoints } from '~/utils/text/unicode'
import type {
  KunMoyuPatchList,
  KunMoyuPatchResource,
  KunMoyuRenderedResource
} from '~/types/api/kun/moyu-moe'

// v2: 资源行的 note (markdown 原文) 换成 noteHtml (服务端渲染并净化后的 HTML)。
// 缓存里存的是渲染结果, 所以键带上 note profile 的版本: 渲染策略一变, 旧列表就不再被读到
const MOYU_PATCH_RESOURCE_CACHE_KEY_PREFIX = `moyu:patch-resource:v2:n${KUN_MARKDOWN_PROFILES.note.version}`
const NEXTMOE_API_TIMEOUT_MS = 10 * 1000

const logMoyuError = (message: string, error: unknown) => {
  kunLog('cache.degraded', { ns: 'moyu:patch-resource', op: message }, error)
}

const fetchMoyuPatchResources = async (
  vndbId: string,
  apiKey: string
): Promise<KunMoyuPatchResource[]> => {
  const url = new URL('/v2/moyu/patches', process.env.KUN_NEXTMOE_API_BASE)
  // nsfw 缺省只回全年龄页, 旧 hikari 不做分级过滤, 须显式放开
  url.search = new URLSearchParams({
    refs: `vndb:${vndbId}`,
    nsfw: 'true',
    include: 'resources,publisher'
  }).toString()

  const res = await kunOutboundFetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    timeoutMs: NEXTMOE_API_TIMEOUT_MS
  })
  if (!res.ok) {
    const problem = (await res.json().catch(() => null)) as {
      code?: string
    } | null
    throw new Error(
      `NextMoe moyu API error: ${res.status} ${problem?.code ?? ''}`.trim()
    )
  }

  const list = (await res.json()) as KunMoyuPatchList
  return list.items[0]?.resources ?? []
}

// 第三方备注进渲染管线的长度预算。上游契约没有给 note 设上限, 而渲染是同步的 CPU 开销
// (构造出来的最坏形状每 1 万字约 0.5 秒), 这笔开销以前花在访客的浏览器里:
// - 单条取本站资源备注的上限 (validations/patch.ts), 别的站点的内容不比本站用户自己能提交的更贵;
// - 一份列表合计 5 条写满的量 (正常的备注只有几百字), 用完之后的备注不再解析;
// - 逐条渲染, 两条之间让出事件循环, 一次阻塞不超过单条的开销。
// 单条按码点数 (与 zod 的 max 一致), 合计按码元记账 (只会更严)
const MOYU_NOTE_MAX_LENGTH = 10007
const MOYU_NOTES_TOTAL_MAX_LENGTH = 5 * MOYU_NOTE_MAX_LENGTH
const MOYU_NOTE_TRUNCATED_NOTICE = '\n\n……（备注较长, 未完整显示）'

// 备注与本站的资源备注走同一条管线 (note profile): 同一份净化策略, 链接带同样的标记。
// 渲染结果随整份列表进缓存, 不另写一份按内容的渲染缓存
const renderMoyuResources = async (
  upstream: KunMoyuPatchResource[]
): Promise<KunMoyuRenderedResource[]> => {
  const rendered: KunMoyuRenderedResource[] = []
  let budget = MOYU_NOTES_TOTAL_MAX_LENGTH

  for (const { note, ...resource } of upstream) {
    // 契约里 note 是必有的字符串; 不是字符串的按没写备注处理, 不让一行坏数据拖垮整份列表
    if (typeof note !== 'string' || !note) {
      rendered.push({ ...resource, noteHtml: KUN_EMPTY_SAFE_HTML })
      continue
    }

    const limit = Math.min(MOYU_NOTE_MAX_LENGTH, budget)
    const head = note.length > limit ? sliceCodePoints(note, limit) : note
    budget -= head.length
    const { html } = await renderKunMarkdown(
      'note',
      head.length < note.length ? head + MOYU_NOTE_TRUNCATED_NOTICE : note,
      { cache: false }
    )
    rendered.push({ ...resource, noteHtml: html })

    await new Promise<void>((resolve) => {
      setImmediate(resolve)
    })
  }

  return rendered
}

export const getMoyuPatchResources = async (
  vndbId: string
): Promise<KunMoyuRenderedResource[] | string> => {
  const apiKey = process.env.KUN_NEXTMOE_API_KEY
  if (!apiKey) {
    return []
  }

  const cacheKey = `${MOYU_PATCH_RESOURCE_CACHE_KEY_PREFIX}:${vndbId}`
  try {
    const cached = await getKv(cacheKey)
    if (cached) {
      return JSON.parse(cached) as KunMoyuRenderedResource[]
    }
  } catch (error) {
    logMoyuError('Failed to read moyu patch resource cache:', error)
  }

  // 匿名可调且整站共用一把限流密钥: 只放行本站已收录的 vndb_id, 防枚举耗尽配额
  const patch = await prisma.patch.findFirst({
    where: { vndb_id: vndbId },
    select: { id: true }
  })
  if (!patch) {
    return []
  }
  // 收录检查挡不住遍历: 收录的 vndb_id 逐个请求、个个没缓存时照样把上游配额打满 (X05-04)。
  // 所以真要打上游之前再扣整站预算, 缓存命中不扣; 游客没有 uid, 按 IP 计要等 T23 定下可信代理
  const denied = await kunAbuseGate(['upstream.moyu'], 'anonymous')
  if (denied) {
    return denied
  }

  let resources: KunMoyuRenderedResource[]
  try {
    // 应答的形状没有校验 (类型只是断言), 所以渲染也放在这个 try 里: 上游给了意料之外的东西
    // 与请求失败同样处理 —— 记日志、回文案、不写缓存。渲染不出来的备注由管线自己降级成纯文本
    resources = await renderMoyuResources(
      await fetchMoyuPatchResources(vndbId, apiKey)
    )
  } catch (error) {
    kunLog('external.request_failed', { source: 'moyu', id: vndbId }, error)
    return '获取鲲 Galgame 补丁资源失败'
  }

  try {
    await setKv(
      cacheKey,
      JSON.stringify(resources),
      MOYU_PATCH_RESOURCE_CACHE_DURATION
    )
  } catch (error) {
    logMoyuError('Failed to write moyu patch resource cache:', error)
  }

  return resources
}
