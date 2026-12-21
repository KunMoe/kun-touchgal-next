import { getMeiliClient } from '~/lib/meilisearch'
import { GALGAME_INDEX } from './settings'
import { MeiliProtocolError } from './failure'

// 超时即中止请求, 由 withMeiliEngine 归为 Meilisearch 不可用并换到 basic 引擎
export const SEARCH_QUERY_TIMEOUT_MS = 800

// 相关性下限（_rankingScore 0..1）：仅在有查询词时生效，剔除勉强命中的长尾。调高更严、调低更全。
// 分数是一档一档的，档位随引擎版本变：v1.60.2 的档比 v1.15 整体低约 0.005，原来的 0.4 正好把
// 「在最靠前的字段里错一个字母」那一档 (0.403 → 0.399) 切到线下。0.395 在本地 1.5 万条数据上
// 复现了 v1.15 在 0.4 时的过阈集合 (校准方法与数据见 docs/tasks/carpet-defect-167-search-ranking-rules.md)。
// 换引擎版本要按同样的方法重新校准; 排序规则的先后不影响分数 (v1.60.2 实测)
export const SEARCH_RANKING_SCORE_THRESHOLD = 0.395

export interface GalgameIndexQuery {
  q?: string
  filter?: string
  sort?: string[]
  page: number
  hitsPerPage: number
  attributesToSearchOn?: string[]
}

interface IdSearchResult {
  hits: { id: number }[]
  totalHits: number
}

const isSearchResult = (value: unknown): value is IdSearchResult =>
  typeof value === 'object' &&
  value !== null &&
  'hits' in value &&
  Array.isArray(value.hits) &&
  'totalHits' in value &&
  typeof value.totalHits === 'number'

// 索引是召回层: 只回答「哪些 id、按什么顺序、一共多少」。卡片内容与可见性由调用方拿着
// id 回 PG 裁决 (server/galgame/cards.ts), 这个模块不读文档的其他字段, 也不碰 prisma。
// filter 里的分级 / 屏蔽标签只是召回预筛: 索引陈旧时 total 会把 PG 已不认的条目也算进去。
// 总数直接取这一次查询的 totalHits: 设了相关性阈值时它也是阈值之上的精确数, 不随页码变 (v1.60.2
// 实测, 深页、末页与越界页都一样)。这依赖引擎版本: v1.15 在浅页给的是过阈之前的候选数 (偏大), 页数
// 会随翻页缩水。换版本时要复测这一条, 见 AGENTS.md「换 Meilisearch 版本」
export const queryGalgameIds = async (
  query: GalgameIndexQuery
): Promise<{ ids: number[]; total: number }> => {
  const client = getMeiliClient()
  if (!client) {
    throw new Error('Meilisearch client 未配置')
  }

  const index = client.index<{ id: number }>(GALGAME_INDEX)
  // SDK 只把非 2xx 的应答说成 MeilisearchApiError: 2xx 但正文不是 JSON 时它原样抛出
  // SyntaxError, 正文为空或缺字段时照常 resolve。这两种应答都不是 Meilisearch 给的 (地址指到了
  // 别的服务), 在这里说成 MeiliProtocolError, 归「没配好」, 不让它们看上去像代码自己的错
  let res: unknown
  try {
    res = await index.search(
      query.q ?? '',
      {
        filter: query.filter || undefined,
        sort: query.sort && query.sort.length > 0 ? query.sort : undefined,
        attributesToSearchOn: query.attributesToSearchOn,
        // 与 basic 引擎的多关键词 AND 语义对齐
        matchingStrategy: 'all',
        // 纯筛选/浏览端点 q 为空、所有文档得分 1.0，阈值不生效；仅约束有文字搜索的场景
        rankingScoreThreshold: query.q
          ? SEARCH_RANKING_SCORE_THRESHOLD
          : undefined,
        page: query.page,
        hitsPerPage: query.hitsPerPage,
        attributesToRetrieve: ['id']
      },
      { signal: AbortSignal.timeout(SEARCH_QUERY_TIMEOUT_MS) }
    )
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new MeiliProtocolError('Meilisearch 的应答不是 JSON', error)
    }
    throw error
  }
  if (!isSearchResult(res)) {
    throw new MeiliProtocolError('Meilisearch 的应答缺少 hits / totalHits')
  }
  return { ids: res.hits.map((hit) => hit.id), total: res.totalHits }
}
