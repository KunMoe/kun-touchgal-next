---
paths:
  - 'prisma/schema/**'
  - 'prisma.config.ts'
  - 'db/**'
  - 'scripts/db/**'
  - 'prisma/__tests__/*allowlist.test.ts'
  - 'prisma/__tests__/user-fk-actions.test.ts'
---

# 改表与迁移

库的结构与数据变更只走 `db/migrations/`（线性、只追加）。Prisma 只负责契约：schema 根是 `prisma/schema/`，由 `prisma.config.ts` 的 `prisma7Schema(...)` 读入，`pnpm prisma:generate` 生成到 `prisma/generated/`（被忽略，不需要连库）。

## 步骤

1. 改 `prisma/schema`，跑 `pnpm prisma:generate`。
2. `pnpm db:new <slug>` 生成草稿，手改。
3. `pnpm db:snapshot` 刷新 `db/objects.snapshot.sql`。
4. `pnpm db:migrate` 应用到本地库；`pnpm db:verify --prisma` 核对库、迁移、快照与 schema 一致。

第 2、3 步需要一个会被清空的回放库，由 `KUN_DB_SCRATCH_URL` 指定（工具拒绝清空带表的非回放库）：

```bash
docker run --rm -d --name kun-db-scratch -p 127.0.0.1:55433:5432 --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD=kun postgres:17-alpine
export KUN_DB_SCRATCH_URL=postgresql://postgres:kun@127.0.0.1:55433/postgres
```

CI 的 `db-replay` job 从空库回放并执法：改了 schema 没写迁移、改了迁移没刷新快照都会失败。只改不落库的部分（关系字段的名字、注释）没有 DDL，不写迁移，以 `pnpm db:verify --prisma` 无差异为准，不要为它补空迁移。

## 写迁移

- 已合入的迁移文件不可修改（台账记有 checksum），要改就另写一个。函数或触发器每换一代也是一个新迁移，写完整的 `CREATE OR REPLACE`。
- 触发器、函数、部分索引和数据修复同样只写成迁移；旧的旁路载体 `prisma/sql/` 与 `migration/ensure*.ts` 已删除，不要再建。
- 大表上的索引拆到 `.notx.sql`，用 `CONCURRENTLY`。
- 需要新代码先上线的收缩与回填写 `-- phase: post`，并注明回滚影响。
- pre 迁移不能排在尚未执行的 post 迁移之后，部署时会以 `pending-post-before-pre` 拒绝：新代码不依赖它时把它也写成 post，否则等前一个 post 部署并执行完再合入。被拒绝时，只有带那个 post 的版本已经上线才可以补跑 `pnpm db:migrate --phase post`；还没上线就先部署一个不含这个 pre 的版本。
- 不要就地改在线的表上列的类型（`ALTER COLUMN … SET DATA TYPE`，varchar 改 text 也算）：在线构建已缓存的语句会报 `0A000 cached plan must not change result type`，直到连接回收。确实要改就加新列、双写、切读、删旧列。
- 派生列（`game` 的三个计数列与 `released_sort`、`game_tag.count`、`game_company.count`、`game_rating_stat.weighted`）只由触发器维护，应用层不写。
- `weighted` 是「评分」排序用的加权分（每部作品垫 10 票、每票 6.87 分，没有评分的为 0；算式只在迁移 0039 的触发器里），两个搜索引擎都按它排，卡片与作品页显示的仍是算术平均 `avg_overall`。不要改回按 `avg_overall` 排：标签页与会社页的前排会全是一两票的满分作品。

## 表间引用

- 一律声明 `@relation`：依附物应随目标消失的用 `Cascade`，要留作历史的用 `SetNull`（列可空）。
- 不新增 `(type, id)` 多态对，不拿 URL 或拼接出来的字符串当连接键、去重键或判别条件。
- 没有外键的整型 `*_id` / `*_by` 列登记在 `prisma/__tests__/soft-reference-allowlist.test.ts` 的 `SOFT_REFERENCES` 并写理由（双向执法、只减不增），提交里说明为什么不能用外键。软引用由消费方自己解析（审核任务见 `server/moderation/contentRef.ts`），删除方的清理只是尽力而为。
- 新增指向 `user` 的外键，先在 `server/account/userReferences.ts` 归类为 cascade / set-null / purge。

## 不要直接跑 Prisma 的迁移命令

`prisma db update` / `prisma migrate` 会把 schema 里声明不了的部分索引、表达式索引与 CHECK 约束当成多余的删掉，也不询问（用户名与邮箱的大小写唯一靠的就是其中两个）。

- 本地原型用 `pnpm prisma:push`（会丢数据时加 `--accept-data-loss`）。落成迁移后用 `pnpm db:migrate --mark-applied <版本> --reason <依据>` 登记，或先撤掉原型改动再 `pnpm db:migrate`。
- 库里没有 Prisma 的契约签名表，`prisma/createClient.ts` 因此关掉了首次查询时的签名核对；库与 schema 是否一致由 `pnpm db:verify --prisma` 查。

## 台账与接入已有库

- 迁移台账在独立的 `kun_meta` schema。库用户不是库的属主时建不了它，首次 `pnpm db:migrate` 会报出要由属主执行一次的 `CREATE SCHEMA kun_meta AUTHORIZATION …`。
- 已有库首次接入（由 `prisma:push` 建起来，或恢复的备份没带 `kun_meta`）时 `db:migrate` 拒绝执行。先 `pnpm db:inspect --counts`；与 schema 的差异为 0 条才可以用 `pnpm db:migrate --mark-applied 0001 --reason <依据>` 登记基线，对象一致且对账为 0 的其他版本可一并登记，其余交给 `pnpm db:migrate` 执行，最后 `pnpm db:verify --prisma --counts`。
- 登记只记账、不改数据。`released_sort` 的回填（0003）若是实际执行而不是登记，受影响的搜索文档由 05:00 的对账重写，要立即生效就跑 `pnpm search:reconcile`。
