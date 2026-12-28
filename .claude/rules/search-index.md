---
paths:
  - 'server/search/**'
  - 'server/tasks/search*.ts'
  - 'lib/meilisearch.ts'
  - 'scripts/search/**'
  - 'app/api/company/route.ts'
  - 'app/api/tag/update.ts'
  - 'app/api/tag/delete.ts'
---

# 搜索：索引的写入、对账与定义

查询侧见 `search-query.md`；换引擎版本见 `search-engine-upgrade.md`。

## 只有一个写者

- Meilisearch 的文档写 API 只出现在 `server/search/sync.ts`，低层应用器 `syncGameToSearch` 也不许别处导入（`kun/inv-search-03`）。不要再加第二个写者。
- 业务写入只入出箱（事务里 `enqueueSearchOutbox`，提交后 kick；或提交后 `queueSearchSync`），不让 Meilisearch 可用性决定数据库写入是否成功。
- 文档的增删改只经 `drainSearchOutbox`：持写锁按批读最新状态，一批合成一个写入任务，写成后按 `(game_id, seq)` 删行；合并任务没写成的行退回逐行，分清是谁被拒。cron 每分钟带 50 秒预算连续取批，请求进程里的即时 kick 只带 2 秒。
- 计数只经同一把写锁内的 `applyCounts`，它先剔除出箱里还挂着行的 id，否则会建出只有计数的残缺文档。计数刷新最多等 90 秒写锁，等不到就跳过并记 warn。不要把计数改成入出箱：view 每 2 分钟落库，会变成请求进程里的整文档重建。
- 写锁是心跳租约：丢了或 cron 进程开始关停时，停在下一批（逐行时下一行）之前。

## drain 的失败分两类（`isEngineWideWriteFailure`）

- 引擎整体收不了写入（连不上、超时、5xx / 408 / 425 / 429、401 / 403 / 404、应答不是 Meilisearch 的、索引不存在或没有主键、任务被取消）：不计次数，这一行往后挪一分钟，本轮结束。
- 其余（文档被拒、构建文档或读 PG 时抛的认不出的错误）：`attempts` 加 1，指数退避（封顶 6 小时），10 次后隔离，`last_error` 记原因。
- 应用写入的入队（默认）复位失败记录；对账的入队（`mode: 'reconcile'`）只换发 seq、不复位。部署后的对账带 `--retry-failed`，隔离行每次部署后重试一轮。只改库、不经应用写入的修复，要等下一次部署或手工 `pnpm search:reconcile --retry-failed` 才解除隔离。

## 对账（`server/search/reconcile.ts`）

- 只读检测、只入箱。比的是文档摘要 `docHash`（`document.ts` 的 `computeSearchDocHash`，剔除 `SEARCH_COUNT_FIELDS`），不是 `game.updated`：关联表写入、标签 / 会社改名、绕过应用层的脚本不推进 `updated`。不要恢复按 `updated` 比对。
- 漏入箱的写入最迟在下一次 05:00 对账时修回。文档形状或构建器输出变了不用手工重建，部署后的对账会重写全部文档（1.5 万份约 1 分钟，cron 排空要一两拍）。
- 计数漂移检测不出来：Meilisearch 从备份恢复之后要整键删掉 `search:counts:fp`，让计数全量重推一次。
- 手工跑 `pnpm search:reconcile` 时，根目录 `.env` 的 Redis 须与运行中的进程一致（写锁在 Redis 里），不确定就加 `--enqueue-only`。它连续 10 分钟没有进展就报错退出，剩下的交给 cron。

## 新增字段的那一版

- 重写完之前旧文档没有新字段。新增过滤或排序字段时，查询侧在字段缺失时要按旧行为处理，下一版再删这层兜底：否则按它过滤会漏掉旧文档、按它排序时旧文档沉底，查询不报错也不降级。
- 新增的是计数字段（`SEARCH_COUNT_FIELDS`）时兜底同样要写，但补上它的不是对账（它不进摘要），是第一轮计数刷新，至多 30 分钟。

## 索引定义（`server/search/indexAdmin.ts`）

- 建索引与 settings 只由它下发（`kun/inv-search-04`），`diffIndexSettings` 只比 `GALGAME_INDEX_SETTINGS` 里声明的键。线上 settings 以代码为准：线上手工改过的声明键会被下一次部署覆盖，要改就改 `server/search/settings.ts`。
- 部署链在切换之前跑 `search:ensure --apply --phase pre`（下发扩张与变更），post 迁移之后跑 `--phase post`（下发收缩）与 `search:reconcile --enqueue-only --retry-failed`。这几步失败只告警，不中止部署，也不改退出码。
- pre 阶段的「变更」按代码的终值下发，同一个键里的删除也提前生效。
- `game` 条数达到 `GALGAME_MAX_TOTAL_HITS` 时 `search:ensure` 非零退出（90% 起记 `search.total_hits_near_limit`）。
- cron 进程启动时只读比对一次：有扩张 / 变更 / 缺索引记 `search.index_drift`（error），只有收缩记 `search.index_drift_contract`（warn）。

## 索引文本（`server/search/text.ts`）

- 被检索的文本字段（`document.ts` 的 `name` / `alias` / `tag` / `company` / `introduction`）与查询词都过 `toSearchText`，规则与理由在它的文件头。新增字段漏了它，`document.test.ts` 会报。
- `localizedAttributes` 只写 `['*']` 加 `['cmn']` 这一条：不要并列几种语言，不要只写几个字段，不要换成 `jpn`（理由在 `settings.ts`）。
- 改 `text.ts` 等于重写整个索引：写完之前（几分钟）含假名的词大面积搜不到。`deploy:rollback` 不碰索引，回滚之后要在旧版本的检出里跑一次 `pnpm search:reconcile`，或等 05:00 的对账。所以那次发布最好与换引擎版本连着做，并重新校准阈值。

## 会社一栏

- 文档的 `company` 写的是关联会社的正式名、别名与母品牌（`document.ts` 的 `toCompanySearchTexts`）：访客搜的多是「柚子社」「型月」这类俗名。按 id 过滤用的 `companyIds` 仍只有关联的会社本身。
- 后台改会社（`PUT /api/company`）是两个判断：名字、别名、母品牌任一有变就给关联作品入出箱（`searchTextChanged`）；关联游戏的详情缓存只在改名时失效（`taxonomyRenamed`）。让文档多读会社的一列时两处一起改。
- 标签的别名不进文档，只改标签别名不入箱。
