import { EXTERNAL_SOURCES } from '~/constants/externalSource'
import { DependencyFailure } from '~/lib/resilience/failure'
import { getBangumiSnapshot } from '~/server/integrations/bangumi'
import { getDlsiteSnapshot } from '~/server/integrations/dlsite'
import { getSteamSnapshot } from '~/server/integrations/steam'
import { getVndbSnapshot } from '~/server/integrations/vndb'
import { ensureCompanies } from '~/app/api/edit/processExternalData'
import type { ExternalSource, ExternalTerms } from '~/constants/externalSource'

export interface PatchExternalIds {
  vndbId: string | null
  bangumiId: number | null
  steamId: number | null
  dlsiteCode: string | null
}

export interface PatchCompanyGathering {
  changed: boolean
  // 各来源给出的会社名个数 (合并去重之前)
  fetched: number
  // 这次没拿到结果的来源。失败已由 server/integrations 在边界上记过日志; 「确实没有」不在其中
  unavailable: ExternalSource[]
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

  const snapshots: ExternalTerms[] = []
  const unavailable: ExternalSource[] = []
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      if (result.value) {
        snapshots.push(result.value)
      }
      return
    }
    // 不是上游的失败就是代码缺陷: 不当成「这个来源暂不可用」吞掉
    if (!(result.reason instanceof DependencyFailure)) {
      throw result.reason
    }
    unavailable.push(requests[index].source)
  })

  // 合并顺序即导入优先级 (EXTERNAL_SOURCES), 官网在会社名首次出现时记录
  const officialWebsiteByName = new Map<string, string[]>()
  const names: string[] = []
  for (const developer of snapshots.flatMap(
    (snapshot) => snapshot.developers
  )) {
    names.push(developer.name)
    const name = developer.name.trim()
    if (name && developer.website && !officialWebsiteByName.has(name)) {
      officialWebsiteByName.set(name, [developer.website])
    }
  }

  if (!names.some((n) => n && n.trim())) {
    return { changed: false, fetched: 0, unavailable }
  }

  const mutationState = { tagChanged: false, companyChanged: false }
  const changed = await ensureCompanies(
    patchId,
    names,
    uid,
    mutationState,
    officialWebsiteByName
  )

  return { changed, fetched: names.length, unavailable }
}
