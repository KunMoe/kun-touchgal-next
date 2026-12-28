---
paths:
  - 'server/cache/**'
  - 'server/**/cache.ts'
  - 'server/**/*Cache.ts'
  - 'app/api/utils/*Cache.ts'
  - 'config/cache.ts'
  - 'lib/redis.ts'
  - 'scripts/cache/**'
  - 'app/api/game/**'
  - 'app/api/{tag,company,edit,home,resource,galgame}/**'
  - 'server/{content,game,tag,company,resource}/**'
  - 'server/account/deleteAccount.ts'
  - 'server/storage/gameBanner.ts'
  - 'server/moderation/apply.ts'
  - 'app/api/user/profile/favorite/**'
  - 'server/galgame/galgameQuery.ts'
---

# 共享读缓存

视角（`shared` / `filtered` / `personal`）与缓存键的视角段见 `viewer-and-permissions.md`；提交后的副作用怎样登记见 `transactions-and-locks.md`。Redis 键统一由 `lib/redis.ts` 加 `kun:touchgal` 前缀，TTL 常量在 `config/cache.ts`。

## 写入之后失效

- 「哪次写入要失效哪些缓存」只写在 `server/cache/plan.ts`。写路径在 `kunTx` 的回调里调 `server/cache/publish.ts` 的 `recordKunChanges(ctx, changes)`，只报告改了哪一行与前后状态（`server/cache/changes.ts` 的 `KunChange`），不自己推该删哪个缓存。执行器在提交之后逐条执行、各自隔离，失败只记日志。
- 前后状态只能取行锁下读到的值或删除语句 `RETURNING` 的值，不取事务外快照。
- 没有「立即执行」的版本：在事务回调里立即失效会被并发读回填旧值。
- 内容命令已经经 `server/content/changes.ts` 的 `recordContentChanges` 走同一个规划器，入口不用再报。
- 资源族的三个 helper（`invalidateGameResourceDetailCache`、`invalidateResourceListCache`、`invalidateUserPendingResourceCache`）只许 `server/cache/**` 引用（`kun/inv-cache-01`，迁移脚本除外）。
- 还没接进规划器、仍在提交后直接调各自 helper 的：标签 / 会社列表本身、关联编辑、重写、收藏、删收藏夹时本人的收藏状态、评论的新建与点赞、评价的新建、删号收尾里评论点赞与收藏两项投影。未读标记与会话缓存是一对一的映射，不归规划器。
- 新增一个被共享缓存内嵌的跨行字段，要么在规划里加一条边，要么在 `plan.ts` 的 `KUN_TTL_TOLERATED` 写一条理由与能接受的陈旧上限。把 TTL 调长到超过上限，测试会变红，回来重新论证。
- 下载与点赞不失效资源列表，按这两种排序的列表只靠 60 秒 TTL（登记在 `KUN_TTL_TOLERATED`），不要加回按次换版本的做法。

## 准入：哪些查询能进共享缓存

- 共享的内容缓存必须带可见性条件：列表类只对 `shared` 视角读写，能看到待审核内容的管理员与作者绕过。键里的视角段用 `toCacheVariant(view)` 现算，不从 Prisma `where` 反推，也不另传一个键。
- 客户端任取的值（页码、筛选、每页条数、id）不得决定键的数量，否则匿名请求决定 Redis 里有多少个键。只限取值域不够，合法的筛选组合本身就多到铸不完。
- 放宽准入之前先算清键数的上界（现在的上界写在各缓存模块的注释里）。准入只决定缓存与否，不改校验与结果；键仍带全部维度，放宽时才不会撞键。
- 现在的准入，其余查询一律走 `bypass` 直连回源：
  - 作品列表、标签页与会社页的作品（`app/api/utils/galgameListCache.ts`）：不带任何筛选、每页 `GALGAME_LIST_PAGE_SIZE` 条、评分人数为 0 或 10 的前 10 页（`SHARED_LIST_CACHE_MAX_PAGE`）。
  - 资源列表（`server/resource/cache.ts`）：每页 `RESOURCE_LIST_PAGE_SIZE` 条的前 10 页。
  - 标签列表与会社列表：每页 `TAG_COMPANY_LIST_PAGE_SIZE` 条的前 200 页（`TAG_COMPANY_LIST_CACHE_MAX_PAGE`）。深页命中率高，所以取得比现有总页数宽，标签约 129 页，接近 200 页时要调大。
  - 评论分页（`server/game/comment/cache.ts`）：每页 `GAME_COMMENT_PAGE_SIZE` 条的前 10 页，按深链换算之后的页码判。
- 界面改每页条数要连对应的常量一起改，否则列表一律回源。
- 按作品分片的两个缓存（评论分页、作品资源）先经 `app/api/game/_queries.ts` 的 `isExistingGame` 确认作品存在，再读版本键，不要改成并行：作品资源的版本键缺失时，读侧会铸一个 24 小时的新值。资源评论区在入口已按 `(id, game_id)` 查到过资源，不用再查。
- 年月筛选只有一个规范形，`server/galgame/galgameQuery.ts` 的 `canonicalizeGalgameDateQuery`：Prisma 条件、Meilisearch 的 `buildReleasedFilter` 与列表缓存键都从它出，不要在别处各自解释年月。

## 新增或修改一个缓存

- 读穿透的 JSON 缓存只经 `server/cache/jsonCache.ts` 的 `createKunJsonCache({ namespace, ttlSeconds, singleflight })`，新命名空间先加进 `server/cache/stats.ts` 的 `KunCacheNamespace`。
- 准入与拼键归调用方：准入不过调 `bypass(回源)`；键算不出来（版本读故障）给 `getOrLoad` 传 `null`；可以传还没读完版本的 Promise。Redis 出任何错都不让请求失败。
- 版本键只经 `server/cache/versionScope.ts` 的 `kunVersionScope(family, 策略, 分片号?)`，策略二选一：
  - `KUN_PERSISTENT_VERSION`：不带 TTL，缺失回落 `'0'`，只用于 volatile-lfu 下不会被驱逐的键。
  - `kunExpiringVersion(秒)`：带 TTL，缺失时铸造随机命名空间。现在只有作品资源（`game:resource:detail:version`）用它。
- 不要给 persistent 的键只补 TTL：被驱逐之后回落 `'0'` 会让已失效的条目复活。要带 TTL 就把策略改成 expiring，存量键用 `SCAN` 分批 `EXPIRE` 补，不要批删（会让全部在线用户的鉴权缓存同时冷启动）。
- 版本的读写按场合选：
  - 读用 `readKunVersion` / `readKunVersions`，故障返回 `null`；失效用 `bumpKunVersions`，永不抛。
  - 要与别的写进同一条脚本的用 `kunVersionBumpKv`，失败随那次写入抛出。
  - 与数据键同一次 MGET 读出的用 `persistentVersionOf`，它只收 persistent。
- 缓存模块（`server/**/cache.ts`、`app/api/**/cache.ts`、`app/api/utils/*Cache.ts`）不静态导入 `lib/redis`（`kun/inv-cache-02`）。没迁的三个列在规则的 `ignores` 里，迁走一个删一条。
- 键与值的格式由 `server/cache/__tests__/keyFormat.test.ts` 与各 viewer-matrix 测试的字面量钉住。改格式是有意的变更，上线会冷启动一个 TTL。

## 度量与游戏详情的直读开关

- 缓存留不留看度量，不看失效点有多少。每个进程每 5 分钟往 stdout 写一行 `kun.cache.stats`，用 `pnpm cache:stats <pm2 的 out 日志...>` 汇总；结果各类的含义在 `server/cache/stats.ts`，耗时判据在 `scripts/cache/lib/summary.ts` 的 `evaluateG1`。
- 经 `createKunJsonCache` 的由原语自己记；游戏详情、收藏状态、未读标记在各自的读取点调 `kunRecordCacheOutcome`。
- 走 `bypass` 的是另一类查询（带筛选、深页、个人视角），所以这些命名空间的 `direct` 与 `hit` 不能直接比，不能拿耗时判定裁定去留。
- 游戏详情有直读开关 `KUN_GAME_DETAIL_CACHE=off`（`app/api/game/pageData.ts`）。生产用 pm2 的环境变量加 `pm2 reload --update-env` 切换，只改根目录 `.env` 要重新构建才生效。
- 关掉期间失效调用点照常执行。对照得出结论（直读至少一周，比耗时、连接获取超时与连接数、库 CPU）之前，不要删这些失效点，也不要把失效函数改成空实现：切回来会留下整段 TTL 的陈旧。
