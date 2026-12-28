import type { Settings } from 'meilisearch'

export const GALGAME_INDEX = 'galgame'

// 下面的 rankingRules 用到的 attributeRank / wordPosition 自 v1.36.0 起才有。indexAdmin.ts
// 下发与核对之前查这个版本; 实际跑的版本钉在 compose.yaml (__tests__/engineVersion.test.ts 核对)
export const MEILI_MIN_ENGINE_VERSION = '1.36.0'

// 'x.y.z' 或 'x.y.z-rc.n' 取前三段; 认不出返回 null
const parseEngineVersion = (version: string): number[] | null => {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version)
  return match ? match.slice(1).map(Number) : null
}

export const isSupportedEngineVersion = (version: string) => {
  const actual = parseEngineVersion(version)
  const minimum = parseEngineVersion(MEILI_MIN_ENGINE_VERSION)
  if (!actual || !minimum) {
    return false
  }
  const differs = actual.findIndex((part, i) => part !== minimum[i])
  return differs === -1 || actual[differs] > minimum[differs]
}

// 精确总数 / 深分页上限，须大于全库 game 条数并随增长调整
export const GALGAME_MAX_TOTAL_HITS = 20000

export const GALGAME_STOP_WORD: Record<string, true> = {
  的: true,
  之: true,
  了: true,
  而: true,
  与: true,
  與: true,
  及: true,
  或: true
}
export const GALGAME_STOP_WORDS = Object.keys(GALGAME_STOP_WORD)

export const GALGAME_INDEX_SETTINGS: Settings = {
  // 顺序即字段权重：标题 > 别名 > 标签 > 会社 > 外部 ID > 介绍
  searchableAttributes: [
    'name',
    'alias',
    'tag',
    'company',
    'vndbId',
    'vndbRelationId',
    'dlsiteCode',
    'introduction'
  ],

  filterableAttributes: [
    // 注册为可过滤以支持外部 ID 精确直查（见 filter-builder matchExactIdQuery）
    'vndbId',
    'vndbRelationId',
    'dlsiteCode',
    'type',
    'language',
    'platform',
    'contentLimit',
    'tagIds',
    'companyIds',
    'releasedYear',
    'releasedMonth',
    'ratingCount',
    // 读音键 (pinyin.ts), 主查询 0 条时按它整键相等再找一次。它们不进 searchableAttributes:
    // 加一个检索字段会改变全部查询的相关度分数, query.ts 的阈值要重新校准
    'namePinyin',
    'aliasPinyin'
  ],

  sortableAttributes: [
    'created',
    'resourceUpdateTime',
    'view',
    'download',
    'favoriteCount',
    // 查询已经不按它排; 8ecdf572 及更早的版本还按它排, 不再需要回滚到那里之后可以删
    'avgRating',
    'weightedRating',
    'releasedSort',
    // 仅作排序并列时的稳定 tiebreaker
    'id'
  ],

  // 有关键词时排序控件的语义: 先按命中了哪个字段分档 (attributeRank, 先后即上面
  // searchableAttributes 的顺序), 档内严格按用户所选排序。sort 的末位恒有 id 兜底
  // (buildGalgameSearchSort), 所以 sort 之后的几条只在不带 sort 的查询里起作用, 也就是 /search
  // 的「相关度」: 词在字段里的位置 (wordPosition)、exactness, 都相同时收藏多的在前, 最后由 id
  // 定先后 (没有它, 翻页会重复或漏条)。合在一起的旧规则 attribute 把词位排在 sort 之前: 选了
  // 「发售时间」也是标题以关键词开头的旧作排在前面 (X10-01)。两条新规则不能与 attribute 同列,
  // 最低引擎版本见上面的 MEILI_MIN_ENGINE_VERSION。前七条就是 v1.60.2 新建索引的默认值
  rankingRules: [
    'words',
    'typo',
    'proximity',
    'attributeRank',
    'sort',
    'wordPosition',
    'exactness',
    'favoriteCount:desc',
    'id:desc'
  ],

  // 与 matchingStrategy:'all' 配套：仅剔除从不承载标题语义、jieba 下能干净切出的虚词/连词。
  // 否则 的/之 会成为「必含词」，让「时间奏响的」这类部分标题命中一切共享 时间+的 的无关标题。
  // 刻意保守：不含代词(你/我/她)、否定(不)、兼作名词/动词的同形词(地/得/着/是/在/有)；含简繁双形(与/與)
  stopWords: GALGAME_STOP_WORDS,

  typoTolerance: {
    enabled: true,
    minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
    // 外部 ID 是精确 token，容错会造成错号命中（如 v1965 模糊匹配 v1985）
    disableOnAttributes: ['vndbId', 'vndbRelationId', 'dlsiteCode']
  },

  // 站内俗称/缩写词库，上线后按零结果搜索词持续补充
  synonyms: {},

  // 精确总数与深分页上限，须大于全库 game 条数并随增长调整
  pagination: { maxTotalHits: GALGAME_MAX_TOTAL_HITS },

  // 汉字一律按中文切词 (假名在写入与查询之前已由 text.ts 隔开, 不靠引擎切)。
  // 只写一种语言: 并列几种等于没写, 引擎对每段文本、每条查询各猜一种, 「戦国」「黄昏」在标题里
  // 按日文切、单独搜索时按中文切, 对不上就漏掉。
  // 覆盖全部字段: 查询按被搜字段里写了规则的那几个定语言, 漏写会社时它的文本仍由引擎猜,
  // 近一成会社名搜不到自己的作品。
  // 不选 jpn: 只有中文分词把简体、繁体与日文汉字归成同一个字, 换成 jpn 之后繁体输入有七成多
  // 找不到简体标题 (比较数据见 docs/tasks/commit-review-4fc5977d-0bd15e23.md 的 B1)
  localizedAttributes: [{ attributePatterns: ['*'], locales: ['cmn'] }]
}
