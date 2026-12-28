---
paths:
  - 'lib/http/kunOutboundFetch.ts'
  - 'lib/resilience/**'
  - 'server/integrations/**'
  - 'constants/externalSource.ts'
  - 'utils/externalSource.ts'
  - 'app/api/edit/{vndb,bangumi,steam,dlsite}/**'
  - 'app/api/edit/processExternalData.ts'
  - 'app/api/game/introduction/company/**'
  - 'components/edit/components/{TagField,CompanySummary}.tsx'
---

# 出站 HTTP 与外部元数据来源

名字怎样落成标签 / 会社见 `terms.md`；抓取结果怎样并入编辑表单见 `edit-game-form.md`。

## 服务端出站 HTTP

- 只经 `lib/http/kunOutboundFetch.ts` 的 `kunOutboundFetch`，服务端代码（含 `app/` 下的 Server Component，带 `'use client'` 的文件除外）不直接调全局 `fetch`（`kun/inv-outbound-01`）。
- 每次都带超时，不给取默认 10 秒，调用方的 `signal` 与超时合并。
- 失败原样抛出，怎样分类只在 `lib/resilience/failure.ts`，封装里不要再包一层错误。它不读 body、不对非 2xx 抛错、不记日志，这些由调用方做。

## 外部元数据来源（VNDB、Bangumi、Steam、DLsite）

- 只经 `server/integrations/` 的适配器访问。发请求用 `core.ts` 的 `requestIntegrationJson`，用调用方给的 `z.looseObject` schema 校验应答：只声明读到的字段，已知会漂移的标为可空。
- 「上游没有这个条目」返回 `null`，哪些应答算「没有」由适配器用 `notFoundStatuses` 登记，默认不登记，不要把 404 一律当「没有」：代理换了路由、地址写错也是 404。现有的登记：
  - Bangumi 带令牌时的 404。
  - DLsite 的 404，且应答体要对上 `notFoundBody` 的 `DLSITE_PRODUCT_NOT_FOUND`。
  - Steam、VNDB 不登记。
- 其余失败抛带范围的 `DependencyFailure`（`dependency` 是来源名），并只在这里记一次 `external.request_failed`，调用方不再记。上游的应答体不进日志：Steam 代理的 504 错误页会带调用方 IP。
- 路由的 catch 只写 `return NextResponse.json(integrationFailureMessage(error))`，它是失败到中文文案的唯一映射。不是上游失败的错误它原样抛出，交给 `onRequestError`。
- 每个来源的导入策略（VNDB 的 `toVndbImportedTags` / `VNDB_DEVELOPER_TYPES`、Bangumi 的 `BANGUMI_TAG_POLICY`、Steam 的脏词表）只在它的适配器里，编辑页抓取与会社抓取共用。
- 会社抓取（`_gatherCompanies.ts`）四个来源各自 settle，失败的来源连同原因经同一个 `integrationFailureMessage` 报出。
- Bangumi 没配 `KUN_BANGUMI_TOKEN` 时不带 `Authorization`（空令牌的 `Bearer ` 会被回 401），匿名 404 按凭据问题报。

## 跨来源的规则（`utils/externalSource.ts`）

- 导入优先级 `EXTERNAL_SOURCES`、按名字去重、官网取首见、删 chip 只在这里。编辑页的 chip、`processSubmittedExternalData` 入库的行与会社抓取都由 `collectExternalTerms` 产生。
- 字段经 `constants/externalSource.ts` 的 `EXTERNAL_SOURCE_META` 登记表找，不按字段名逐个手写。
- 去重键 `normalizeExternalName` 去首尾空白、去完为空的丢弃，标签与会社一样（站长裁定）；入库的也是去空白后的名字。
- `EXTERNAL_SOURCES` 不是外部 ID 查重的顺序，后者是 `app/api/edit/update.ts` 里另一条已裁定的顺序。
