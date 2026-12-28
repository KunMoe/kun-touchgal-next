---
paths:
  - 'server/term/**'
  - 'utils/term/**'
  - 'validations/{tag,company}.ts'
  - 'app/api/tag/**'
  - 'app/api/company/**'
  - 'app/api/search/tag/**'
  - 'app/api/edit/{batchTag,processExternalData}.ts'
  - 'app/api/game/introduction/{tag,company}/**'
  - 'server/search/resolve.ts'
  - 'server/galgame/basicSearch.ts'
  - 'components/tag/**'
  - 'components/company/form/**'
  - 'components/game/introduction/{Tag,Company}.tsx'
  - 'components/game/introduction/term/**'
  - 'migration/tagCleanup/**'
---

# 标签与会社：词条身份、别名与关联编辑器

外部来源的抓取与跨来源去重见 `integrations.md`；索引文本里的会社一栏见 `search-index.md`。

## 一个名字指向哪个词条（`server/term/identity.ts`）

- 解析、新建与查重只在这个文件，不在入口各写一份比较。经它的有：手动标签（`applyManualTagChange`）、外部来源的标签与会社（`ensureTagsWithSources`、`ensureCompanies`）、管理端新建与编辑的查重（`findTermConflict`）。
- 名字区分大小写、精确匹配，优先于别名；按别名命中多条时取 id 最小的一条。
- 外部来源也一样：来源给的名字命中存量词条的别名时只关联、不新建。这是站长裁定，不要改成标签只认名字，否则并进别名的写法下次导入又会各建一条。
- 会社的母品牌只是检索的召回语义，写侧解析不认。
- 新建走 `createTerms`，再用 `readTermIds` 按名回读，这样并发方刚建好的同名行也能拿到。两步分开调用：回读失败时，调用方已经记下「新建过」，照样失效列表缓存。
- 管理端编辑把库里现在的那一行作为 `self` 传给 `findTermConflict`，由它自己比出这次改了的名字与新加的别名，调用方不先过滤。存量里已经撞上别人的不拦，否则只改简介也存不了。

## 别名的规范形

- 规范形（去首尾空白加 `toLowerCase`）只定义在 `utils/term/normalize.ts` 的 `aliasKey`，会社的母品牌同样。zod 在入库前规范化（`normalizeAliasList`），管理端录入框调 `aliasKey`。不用 PG 的 `lower()`：两边的大小写映射不保证一致。
- 按别名比较只经 `server/term/match.ts`（`termAliasFilter`、`tagNameMatchWhere`、`companyNameMatchWhere`）或 `aliasLookupForms`，不要在调用点写 `listHas(tag.alias, q)`。`server/search/resolve.ts` 与 basic 引擎同经这里，两边的匹配语义要保持一致。
- 库里的别名全是规范形，比较时只拿规范形去比。绕过 zod 直接写库的别名（手工 SQL、一次性脚本）要先过 `normalizeAliasList`，否则按别名找不到。

## 详情页的关联编辑器

- 只有 `components/game/introduction/term/GameTermEditor.tsx` 一个，按 `kind` 取 `kinds.ts` 的配置。`Tag.tsx` / `Company.tsx` 只按名字传 `kind`，经 `dynamic(..., { ssr: false })` 加载，不静态导入 `kinds.ts`，否则搜索框与图标会回到 `/[id]` 的入口块。
- 编辑态是 `draft.ts` 的期望集合（`base` / `desired` 两份 id → 对象，纯 TS，用例在 `term/__tests__/`）。勾选态只看 `desired`，与加载了哪一页候选无关；选中项存对象本身，不回候选页反查，也不从候选页拼写结果。
- 草稿只在打开弹窗时播种，不要随 `items` 重置：跟着重置会清空勾选。
- 写接口 `/api/game/introduction/{tag,company}` 的 POST / PUT 仍是只增或只删的事务，不要并成一个同事务增删的接口：现在这样不会出现跨语句死锁。不论有无变化，都回传当前完整关联 `{ items }`。
- 编辑器先 PUT（删）后 POST（增），每一步成功就用回传列表替换 chips 并 `rebase` 草稿；失败时弹窗保留，草稿里只剩没落库的差量。任一步写成功就 `router.refresh()`，否则后退回到本页时会显示旧关联。
- 候选经 `useKunKeyedQuery` 取，只显示 `dataKey` 等于当前搜索键的数据。已取到的候选重新打开弹窗时不重取，上次失败的重取一次，同一个词再点搜索（或回车）照样重取。
