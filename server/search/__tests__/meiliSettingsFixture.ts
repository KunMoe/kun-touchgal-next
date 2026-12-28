// 测试夹具 (不是测试文件): Meilisearch v1.60.2 的 getSettings() 原样输出, 含引擎补的默认值。
// 返回时 sortableAttributes / stopWords / typoTolerance.disableOnAttributes 已排序,
// filterableAttributes 保持写入顺序 (与 v1.15.2 相同; v1.60.2 多出 wordPosition 键)。
// 换引擎版本时从新引擎重新取一遍 (compose.yaml 的版本)

import type { Settings } from 'meilisearch'

// 下发过 GALGAME_INDEX_SETTINGS 并写入了全部文档的 galgame 索引
export const LOCAL_V1_60_2_SETTINGS: Settings = {
  displayedAttributes: ['*'],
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
    'namePinyin',
    'aliasPinyin'
  ],
  sortableAttributes: [
    'avgRating',
    'created',
    'download',
    'favoriteCount',
    'id',
    'releasedSort',
    'resourceUpdateTime',
    'view',
    'weightedRating'
  ],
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
  stopWords: ['与', '之', '了', '及', '或', '的', '而', '與'],
  nonSeparatorTokens: [],
  separatorTokens: [],
  dictionary: [],
  synonyms: {},
  distinctAttribute: null,
  proximityPrecision: 'byWord',
  typoTolerance: {
    enabled: true,
    minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
    disableOnWords: [],
    disableOnAttributes: ['dlsiteCode', 'vndbId', 'vndbRelationId'],
    disableOnNumbers: false
  },
  wordPosition: { enabled: true },
  faceting: { maxValuesPerFacet: 100, sortFacetValuesBy: { '*': 'alpha' } },
  pagination: { maxTotalHits: 20000 },
  embedders: {},
  searchCutoffMs: null,
  localizedAttributes: [{ attributePatterns: ['*'], locales: ['cmn'] }],
  facetSearch: true,
  prefixSearch: 'indexingTime'
}

// createIndex 之后、下发任何 settings 之前的新索引
export const FRESH_V1_60_2_SETTINGS: Settings = {
  displayedAttributes: ['*'],
  searchableAttributes: ['*'],
  filterableAttributes: [],
  sortableAttributes: [],
  rankingRules: [
    'words',
    'typo',
    'proximity',
    'attributeRank',
    'sort',
    'wordPosition',
    'exactness'
  ],
  stopWords: [],
  nonSeparatorTokens: [],
  separatorTokens: [],
  dictionary: [],
  synonyms: {},
  distinctAttribute: null,
  proximityPrecision: 'byWord',
  typoTolerance: {
    enabled: true,
    minWordSizeForTypos: { oneTypo: 5, twoTypos: 9 },
    disableOnWords: [],
    disableOnAttributes: [],
    disableOnNumbers: false
  },
  wordPosition: { enabled: true },
  faceting: { maxValuesPerFacet: 100, sortFacetValuesBy: { '*': 'alpha' } },
  pagination: { maxTotalHits: 1000 },
  embedders: {},
  searchCutoffMs: null,
  localizedAttributes: null,
  facetSearch: true,
  prefixSearch: 'indexingTime'
}
