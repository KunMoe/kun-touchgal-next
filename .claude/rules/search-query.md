---
paths:
  - 'server/search/**'
  - 'server/galgame/**'
  - 'lib/meilisearch.ts'
  - 'app/search/**'
  - 'app/api/search/**'
  - 'app/api/galgame/**'
  - 'app/api/tag/galgame/**'
  - 'app/api/company/galgame/**'
  - 'components/search/**'
  - 'types/api/search.ts'
  - 'utils/galgameFilter.ts'
  - 'validations/search.ts'
---

# 搜索：查询侧

索引怎样写入见 `search-index.md`；换引擎版本见 `search-engine-upgrade.md`。

## 列表与卡片以 PostgreSQL 为准

- Meilisearch 只是召回层：`server/search/query.ts` 的 `queryGalgameIds` 只返回这一页的 id 与总数，卡片一律由 `server/galgame/cards.ts` 的 `fetchGalgameCardsByIds(ids, visibility)` 回 PG 取，并在同一条查询里按视角重新裁决可见性。索引 filter 里的分级 / 屏蔽标签只算召回预筛。
- 不要从索引文档映射卡片，不要把文档字段加回 `attributesToRetrieve`，`query.ts` 不 import prisma。
- 回 PG 重判的只有可见性。属于哪个标签 / 会社、符合哪些筛选、按什么排序仍以索引为准，所以索引陈旧时：这一页可能少于 `limit`（`total` 仍是索引的数），标签页 / 会社页可能多列或漏列，按计数排序时用的是最多滞后 30 分钟的值。

## 用哪个引擎

- 只由 `server/search/failure.ts` 的 `withMeiliEngine(meili, basic)` 决定。`isMeiliEnabled` 只许它导入（`kun/inv-search-01`）；`queryGalgameIds` 只许登记的调用方导入，新增的要写成 `withMeiliEngine` 的 `meili` 回调（`kun/inv-search-02`）。卡片水合放在 `withMeiliEngine` 返回之后。
- 失败的归类与各记什么日志：

  - Meilisearch 不可用（连不上、超时、5xx、408 / 425 / 429）：换到 basic，记 `search.engine_unavailable`（warn）
  - 索引与代码不一致，密钥不对，应答不是 Meilisearch 的（`MeiliProtocolError`）：换到 basic，记 `search.engine_misconfigured`（error）
  - 请求参数被拒：抛 `MeiliBadRequestError`，由路由 / service 翻成业务错误，记 `search.request_rejected`（info）
  - 其余异常（回调里读 PG 失败、代码自己的错）：否，原样抛出

- 判别看错误的 `name` 与 Meilisearch 错误码，不用 `instanceof`，也不能只看 HTTP 状态（「页码非法」与「排序字段没注册」都是 400）。Meilisearch 新增一种会由请求内容触发的错误码时，加进 `REQUEST_ERROR_CODES` 并在 `failure.test.ts` 补一例。
- 会原样进查询的自由文本字段（建议项名称、类型 / 语言 / 平台、年月的元素）在入口就拒绝 NUL 与孤立代理（`utils/text/unicode.ts` 的 `isWellFormedText`），新增字段时套同一个校验。

## basic 引擎

- 关键词搜索的 basic 引擎是 `server/galgame/basicSearch.ts`，与 Meilisearch 不等价，也不打算做成等价，差异列在它的文件头。三个浏览端点（作品列表、标签页、会社页）的 basic 引擎是各自 service 里的 Prisma 查询。
- `/api/search` 的响应带 `engine`（`'meili' | 'basic'`）；搜索页翻页途中引擎变了就回到第 1 页（`utils/galgameFilter.ts` 的 `kunShouldResetEnginePage`）。

## 排序

- 搜索页默认按「相关度」：选它就是不带 `sort` 查索引，先后由 `server/search/settings.ts` 的 `rankingRules` 定。末尾的 `favoriteCount:desc` 与 `id:desc` 只在相关度分不出先后时起作用，不要往前挪，也不要去掉 `id`（翻页会重复或漏条）。
- 「相关度」只在搜索自己的取值表 `GALGAME_SEARCH_SORT_FIELDS` 里，不要加进共用的 `GALGAME_SORT_FIELDS`（另外几处没有关键词）。没有包含关键词时它换成资源更新时间，basic 引擎接手时换成收藏量从多到少。

## 关键词与相关性阈值

- 包含词、排除词与索引文本过同一个 `toSearchText`（规则见 `search-index.md`），再由 `quoteKanaRuns` 把连着的假名写成短语，等于按子串匹配假名。
- 排除词排在包含词之前：引擎数满 10 个包含词就不再往后读。
- 只剩短语的查询（全是假名，或只有排除词）不带相关性阈值（`query.ts` 的 `hasTypoTolerantWord`）。
- 取舍：假名没有错拼容错；只有符号的关键词不参与匹配，全是符号时回 0 条（空的 `q` 会变成浏览全部）。
- 换引擎版本、改 `server/search/text.ts` 或增减检索字段之后要重新校准阈值，方法见 `search-engine-upgrade.md`。

## 按读音重查

- 主查询一条都没有时按读音再查一次（`server/galgame/search.ts` 的 `queryIndex`，只有 Meilisearch 引擎做），筛选与可见性不变。有排除的关键词、关键词带假名或谚文、外部 ID 直查时不重查。检索选项开了「别名」才认 `aliasPinyin`。
- 键的写法只在 `server/search/pinyin.ts`（pinyin-pro 只许它导入，`kun/inv-search-05`）：文档侧 `toPinyinKeys` 把每个前缀都写成键，查询侧 `toPhoneticQueryKeys` 每个关键词出一个键，有的词不带汉字时把全部词连成一个键，按整键相等过滤。
- 不要把读音键挪进 `searchableAttributes`：检索字段每多一个，全部查询的相关度分数跟着变，阈值要重新校准。也不要换成引擎的前缀匹配或错拼容错（实测「原神」会带出「眼神…」「远程…」）。
- 重查看主查询的 `total`（不随页码变），所以翻页不带标记，不要改成只在第 1 页重查。
- 应答的 `phonetic` 标出这一页是按读音找的。搜索页不为它另写提示，这是裁定，不要加回「已显示读音相近的结果」一类的字样。
- 零结果搜索成片报 `invalid_search_filter`、记 `search.engine_misconfigured`，是读音键没登记成过滤字段：跑一次 `pnpm search:ensure --apply`。
