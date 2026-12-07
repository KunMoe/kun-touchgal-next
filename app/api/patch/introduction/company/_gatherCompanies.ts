import { EXTERNAL_SOURCES } from '~/constants/externalSource'
import { DependencyFailure } from '~/lib/resilience/failure'
import { getBangumiSnapshot } from '~/server/integrations/bangumi'
import { getDlsiteSnapshot } from '~/server/integrations/dlsite'
import { getSteamSnapshot } from '~/server/integrations/steam'
import { getVndbSnapshot } from '~/server/integrations/vndb'
import {
  collectExternalTerms,
  officialWebsitesByName
} from '~/utils/externalSource'
import { ensureCompanies } from '~/app/api/edit/processExternalData'
import type { ExternalSource, ExternalTerms } from '~/constants/externalSource'
import type { ExternalTermsBySource } from '~/utils/externalSource'

export interface PatchExternalIds {
  vndbId: string | null
  bangumiId: number | null
  steamId: number | null
  dlsiteCode: string | null
}

export interface PatchCompanyGathering {
  changed: boolean
  // 合并去重之后的会社名个数
  fetched: number
  // 这次没拿到结果的来源各自的失败 (dependency 即来源)。已由 server/integrations 在边界上记过日志;
  // 「确实没有」不在其中
  failures: DependencyFailure[]
}

// 并行抓取四个来源 (与编辑页抓取同一套适配器、同一套导入策略), 跨来源同名合并去重后复用
// ensureCompanies 单次落库。一个来源失败不影响其余来源, 但要报出来: 原先四处各自 catch 成空值,
// 「全挂了」与「确实没有会社」得到同一句话
export const gatherAndEnsurePatchCompanies = async (
  patchId: number,
  ids: PatchExternalIds,
  uid: number
): Promise<PatchCompanyGathering> => {
  const vndbId = ids.vndbId?.trim() || ''
  const dlsiteCode = ids.dlsiteCode?.trim() || ''
  const { bangumiId, steamId } = ids
  // 只抓有外部 ID 的来源
  const fetchers: Record<
    ExternalSource,
    (() => Promise<ExternalTerms | null>) | null
  > = {
    vndb: vndbId ? () => getVndbSnapshot(vndbId) : null,
    bangumi: bangumiId ? () => getBangumiSnapshot(bangumiId) : null,
    steam: steamId ? () => getSteamSnapshot(steamId) : null,
    dlsite: dlsiteCode ? () => getDlsiteSnapshot(dlsiteCode) : null
  }
  const requests = EXTERNAL_SOURCES.flatMap((source) => {
    const fetcher = fetchers[source]
    return fetcher ? [{ source, fetcher }] : []
  })
  const settled = await Promise.allSettled(
    requests.map(({ fetcher }) => fetcher())
  )

  const bySource: ExternalTermsBySource = {}
  const failures: DependencyFailure[] = []
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      if (result.value) {
        bySource[requests[index].source] = result.value
      }
      return
    }
    // 不是上游的失败就是代码缺陷: 不当成「这个来源暂不可用」吞掉
    if (!(result.reason instanceof DependencyFailure)) {
      throw result.reason
    }
    failures.push(result.reason)
  })

  // 与编辑页提交同一个函数合并: 优先级、去重与官网取首见只在 utils/externalSource.ts
  const { companies } = collectExternalTerms(bySource)
  if (!companies.length) {
    return { changed: false, fetched: 0, failures }
  }

  const mutationState = { tagChanged: false, companyChanged: false }
  const changed = await ensureCompanies(
    patchId,
    companies.map((company) => company.name),
    uid,
    mutationState,
    officialWebsitesByName(companies)
  )

  return { changed, fetched: companies.length, failures }
}
