import * as z from 'zod'
import { kunLog } from '~/lib/log.server'
import { lowQualitySteamTags } from '~/lib/steamDirtyTag'
import { requestIntegrationJson } from './core'
import type { SteamSnapshot } from '~/constants/externalSource'

// Steam (经自建的 steamapi 代理) 的唯一客户端 (T56): 编辑页抓取与会社抓取共用

const STEAM_API_BASE = 'https://steamapi.arnebiae.com/api'

// 导入策略 (decision-making/4.steam-data-sync.md): 剔除低质量标签。会社保留开发商的商店页链接作官网
const steamDirtyTags: ReadonlySet<string> = new Set(lowQualitySteamTags)

// 名称、别名与发售日期会是 null: appdetails 对部分游戏返回的外层键不是请求的 appid,
// 代理按 appid 取值就落空 (steam-appdetails-response-key-mismatch), 标签与开发商来自别处仍有值
const steamResponseSchema = z.looseObject({
  success: z.boolean(),
  data: z
    .looseObject({
      name: z.string().nullish(),
      aliases: z
        .looseObject({
          english: z.string().nullish(),
          japanese: z.string().nullish(),
          tchinese: z.string().nullish()
        })
        .nullish(),
      releaseDate: z.string().nullish(),
      tags: z.array(z.string()).nullish(),
      developers: z
        .array(z.looseObject({ name: z.string(), link: z.string().nullish() }))
        .nullish()
    })
    .nullish(),
  warning: z.string().nullish(),
  error: z.string().nullish(),
  message: z.string().nullish()
})

export const getSteamSnapshot = async (
  appId: number
): Promise<SteamSnapshot | null> => {
  const ref = String(appId)
  const body = await requestIntegrationJson({
    source: 'steam',
    ref,
    url: `${STEAM_API_BASE}/app/${appId}/tags?lang=schinese`,
    schema: steamResponseSchema
    // 不登记「没有」的状态码: 代理对不存在的 appid 回的是 Cloudflare 504, 没见过用 404 表示没有,
    // 404 只能是地址不对
  })
  if (!body) {
    return null
  }

  const { data } = body
  // 代理答复了「拿不到」(不存在、锁区): 当作没有这个条目, 上游给的原因记一行备查
  if (!body.success || !data) {
    kunLog('external.not_found', {
      source: 'steam',
      id: ref,
      reason: body.error ?? body.warning ?? body.message ?? null
    })
    return null
  }

  const aliases = data.aliases ?? {}
  return {
    name: data.name ?? null,
    aliases: {
      ...(aliases.english ? { english: aliases.english } : {}),
      ...(aliases.japanese ? { japanese: aliases.japanese } : {}),
      ...(aliases.tchinese ? { tchinese: aliases.tchinese } : {})
    },
    released: data.releaseDate ?? '',
    tags: (data.tags ?? []).filter((tag) => !steamDirtyTags.has(tag)),
    developers: (data.developers ?? []).map((developer) => ({
      name: developer.name,
      ...(developer.link ? { website: developer.link } : {})
    }))
  }
}
