---
paths:
  - 'prisma/*.ts'
  - 'server/**/*.ts'
  - 'app/api/**/*.ts'
  - 'app/oidc/**/*.ts'
  - 'lib/oidc/**/*.ts'
  - 'constants/api/**/*.ts'
  - 'scripts/**/*.ts'
  - 'migration/**/*.ts'
---

# 数据库查询、隐藏列与分页

事务与锁见 `transactions-and-locks.md`；连接池见 `database-pool.md`；改表见 `database-schema.md`。

## 写法（Prisma 8）

- 库只经 `prisma/index.ts` 的单例访问；客户端只在 `prisma/createClient.ts` 构造。
- 查询是 `prisma.orm.public.<表名>` 上的链，最后一个终结方法（`.all()`、`.first()`、`.create(…)`、`.updateAndCount(…)` 等）才执行。它们是惰性的，漏写 `await` 就根本不执行（`kun-typed/no-idle-query`）。同一个 `tx` 上的语句逐条 `await`。
- 投影片段、共享条件与原生 SQL 用 `prisma/builder.ts` 的 `kunModels` / `kunSql` 造（不带连接，纯模块与 mock 了 `~/prisma/index` 的测试都能导入），经 `.with(片段)` 接上去。行类型从片段推（`KunRowOf<typeof 片段>`），共享条件写成 `KunFilter<'表名'>`，可复用 helper 的参数类型写 `KunTx`（顶层 `prisma` 也能传）。
- 条件更新当 CAS 用时写 `updateAndCount`（一条平铺 WHERE 的 UPDATE，返回行数），并配一份 `*.sql.test.ts`。`updateFirst` / `deleteFirst` 只有在条件里有唯一键时才是一条语句，否则先读后写；命中 0 行返回 `null`、不抛错（行必须在的套 `kunExisting`）。
- `include` 与关系计数编译成同一条语句里的相关子查询，不多出往返。回调里收窄了关联行之后，关系的类型一律带 `| null`：外键非空的多对一套 `kunRequired(…)`，别的如实处理 null。同一个关系既要计数又要取访客自己的那一行时写 `.combine({ … })`。
- 数组列在库里可空，读出来过 `server/db/lists.ts` 的 `kunList`；按元素过滤用同文件的 `listHas` / `listHasSome`（走得了 GIN 索引）。
- `.like` / `.ilike` 只收 `server/db/likePattern.ts` 造的模式（`kun/inv-db-01`）。
- `in([...])` 每个值占一个绑定参数，一条语句最多 65535 个，超过就报错：长度没有上界的名单分批，或者用 `kunSql` 配 `kunIntArray` 绑成一个参数。空数组是「一行都不命中」。
- 原生 SQL 只经 `kunSql` 模板：取行的以 `.returnsRow({ 列: 类型 }).build()` 结尾、交给 `query`，只要影响行数的以 `.affectedCount().build()` 结尾、交给 `execute`。时间、数组与 jsonb 用同文件的 `kunTimestamp` / `kunIntArray` / `kunTextArray` / `kunJsonb` 包。
- 访客给的数字绑定成参数，不拼进 SQL 文本：连接层（`prisma/pgClient.ts`）按 SQL 文本给语句命名，每个取值会各留一条预备语句。
- 只取前 N 条的 `.limit(n)` 必须与 `.orderBy(…)` 写在同一条链上（`kun/inv-page-02`）：Prisma 8 不自己补主键排序，不写就取到任意 n 行。

## 隐藏列

- 列能不能离开数据访问层由 `prisma/columnPolicy.ts` 的分级表决定。`user`（`email`、`password`、`two_factor_secret`、`two_factor_backup`、`ip`、`last_login_time`）、`oidc_client`（`client_secret`）、`shop_code`（`code`）三张表有隐藏列，整行读取在发出之前被中间件拒绝（`KunHiddenColumnError`），事务里同样。
- 所以这三张表的读写一律写 `.select(…)`，include 它们的关系时在回调里写；create / update / delete 返回整行也算整行读取，只要行数的写用 `updateAndCount` / `deleteAndCount` / `createAndCount`。计数、聚合与原生 SQL 不受限。漏写由 `kun-typed/no-whole-row` 报。
- 要读隐藏列就把那一列的列名写进 select，不要为了拿到整行把列名列全。点名读取是不是正当，工具分不出来，由评审把关。
- 给 `user` 加列之后先 `pnpm prisma:generate`，tsc 会要求在分级表里给它分级。秘密列的落库方式登记在同文件的 `SECRET_STORAGE`。

## offset 分页

- 只经 `server/db/offsetPage.ts`：`.with(kunPageSlice(input, orderBy))`，手里是偏移量时用 `kunOffsetSlice(offset, take, orderBy)`。别处不写 `.offset(…)`（`kun/inv-page-01`），同一条链上不再另写 `.orderBy` / `.limit`。
- `orderBy` 是末位为本模型主键 `{ id }` 的元组，键写成数据（`{ created: 'desc' }`、`{ like_by: { _count: 'desc' } }`），不是回调。普通的 `X[]` 变量传不进去：产出它的函数把返回类型写成元组（`buildGalgameOrderBy`），或在调用处就地写 `[...前面的键, { id }]`。缺了主键，并列的行翻页时会重复或漏掉。按关系一侧排序的关系表，在关系的键之后再跟关系行自己的 `{ id }`。
- 类型不约束方向，方向也不要统一，跟着支撑索引或既有裁定走；没有索引带着 `id` 的默认 `desc`：
  - 收藏夹内的作品 `{ id: 'asc' }`（对齐 `ugffr_folder_created_id_idx`）；资源列表 `{ id: sortOrder }`。
  - game 列表固定 `{ id: 'desc' }`，与 Meilisearch 的排序对齐。
  - 管理日志与后台的用户、评论、评价列表只按 `{ id: 'desc' }`。用户列表带搜索时仍按 `(created, id)`：命中不到一页的搜索只按主键排，会沿主键倒扫整张 `user`。
- 评论深链定位（`app/api/game/comment/get.ts` 的 `resolveCurrentPage`）的 count 谓词与列表同序，改列表顺序时两处一起改。
- 带 OFFSET 的读取由中间件 `prisma/offsetPageLookup.ts` 改写成先定 id 再取行（不改写的话，被跳过的每一行也要算一遍关系子查询，深页很慢）。不要拿掉它，也不要在调用点手写「先查 id 再查行」的两条语句。
- 刻意没有列表 + 计数的包装，也不钳制页码（越界页返回 `[]`）。

## 改名与 mock

- 改了 schema 的字段名或关系名之后先 `pnpm prisma:generate` 并重启 dev。就地写在查询里的旧名字由 `pnpm typecheck` 报出；先放进变量的条件与写入体、算出来的排序键、原生 SQL 与测试夹具它看不见，要全仓搜索。
- `user` 上关注关系的反向字段按 user 视角命名：`followed_by` 是粉丝，`follows` 是关注的人。读粉丝数 / 关注数是字面映射（`follower ← followed_by`、`following ← follows`），不要对调，也不要把字段改回 `follower` / `following`。新增读它们的站点加进 `app/api/user/__tests__/followCount.sql.test.ts` 的 `sites`，并配两个数不相等的值断言。
- 单测 mock `~/prisma/index` 只用 `prisma/__tests__/support/prismaDouble.ts` 的 `prismaModule({ 表名: { 终结方法: 替身 } })`，不手搓链式的假对象；各终结方法收什么、该回什么在它的文件头。它只锁得住查询的意思，编译出来的 SQL 见 `database-tests.md`。
