---
paths:
  - 'compose.yaml'
  - 'scripts/search/engine.ts'
  - 'scripts/search/setup.ts'
  - 'server/search/settings.ts'
  - 'server/search/__tests__/engineVersion.test.ts'
  - 'server/search/__tests__/meiliSettingsFixture.ts'
---

# 换 Meilisearch 版本

引擎钉在 `compose.yaml`，现为 v1.60.2。引擎拒绝打开别的版本写下的数据目录（只差修订号也一样，启动即退出），分词也可能变。所以换版本就是换一个空卷、从 PG 重建索引，旧卷原样留着回滚，不用 `--upgrade-db`，也不要只改镜像。

## 代码侧

1. `compose.yaml` 的 `image` 写精确版本（`vX.Y` 这类会移动的标签一 `pull` 就起不来），卷名改成 `meili_data_v<版本>`。`engineVersion.test.ts` 核对两者一致、且不低于 `server/search/settings.ts` 的 `MEILI_MIN_ENGINE_VERSION`。
2. 从新引擎重新取 `server/search/__tests__/meiliSettingsFixture.ts` 的两份回读。
3. 重新校准相关性阈值（下一节）。
4. 复测带阈值时 `totalHits` 是不是精确数：同一批查询，首页、中间页、末页、越界页的 `totalHits` 都等于 `hitsPerPage = maxTotalHits` 时实际返回的条数。`queryGalgameIds` 的总数直接取它；v1.15 在浅页给的是过阈之前的候选数（偏大），v1.60.2 上是精确数。

## 校准相关性阈值（`server/search/query.ts`）

分数一档一档的，档位随引擎版本变。

1. 同一份文档灌进新旧两个引擎，按线上的参数抽一批查询：标题词、单 / 双字母错拼、两词组合、中日文片段。
2. 以旧引擎在旧阈值下的过阈集合为基准，只比两边都召回的文档。
3. 取让「旧有新无」加「新有旧无」最少的档间值。

v1.15 → v1.60.2 的数据与脚本见 `docs/tasks/carpet-defect-167-search-ranking-rules.md`（只在站长本机）。

## 生产上

先部署带新 `compose.yaml` 的版本。引擎换好之前 `search:ensure` 两个阶段都 ⚠ 报版本不够、cron 启动记 `search.index_check_failed`，查询照常，用的是旧引擎上的旧定义。然后在检出里依次：

1. `docker compose stop meilisearch`。站点连不上引擎，搜索与列表换到 basic 引擎，成片的 `search.engine_unavailable` 是预期的；出箱 drain 把行挪后、不丢（`search.outbox_deferred`）。
2. `KUN_MEILI_HOST_PORT=7701 MEILISEARCH_HOST=http://127.0.0.1:7701 pnpm search:setup`。在 7701 上用新镜像与新卷起引擎、建索引、下发 settings、全量入箱并排空（1.5 万条约 1 分钟）。站点仍连 7700，看不到半成品的索引；期间的写入进同一个出箱，排空时一起写进新引擎。
3. `pnpm search:engine`（不带覆盖）。容器换回 7700、沿用同一个卷，站点恢复 Meilisearch。
4. `pnpm search:ensure`（应为 0 差异）与 `pnpm search:reconcile --enqueue-only --retry-failed` 收尾。
5. 跑稳之后删旧卷（`docker volume ls` 里的 `<项目名>_meili_data…`）。

## 回滚

`compose.yaml` 换回旧镜像与旧卷名后 `pnpm search:engine`，再 `pnpm search:reconcile` 补上这段时间的写入。旧引擎上 `search:ensure` 报版本不够，查询照常。

## 本地开发

拉到换了版本的 `compose.yaml` 之后跑一次 `pnpm search:setup`。
