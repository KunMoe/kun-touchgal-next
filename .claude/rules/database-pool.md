---
paths:
  - 'prisma/index.ts'
  - 'prisma/createClient.ts'
  - 'prisma/pgClient.ts'
  - 'lib/runtime/**'
  - 'lib/oidc/**'
  - 'ecosystem.config.cjs'
  - 'next.config.ts'
  - 'scripts/release/__tests__/ecosystem.test.ts'
  - 'prisma/__tests__/sessionOptions.db.test.ts'
---

# 连接池与进程级资源

## 每个进程只该有一份的资源

- 经 `lib/runtime/processSingleton.ts` 的 `kunProcessSingleton(name, create)` 构造，`KunProcessSingletons` 接口是台账（现有 `prisma`、`oidc`）。Turbopack 把同一个源文件按层求值两到三次，模块顶层的可变状态是每层一份，不是每进程一份。
- 没有迁的：`lib/redis.ts`（每层一条连接）、`lib/s3.ts`、审核配置的 30 秒缓存、`server/cron.ts` 挂在 `globalThis` 上的作业运行时。要迁 Redis，得把 client 与建连的单飞状态放进同一个槽，只共享 client 会多出一个首请求失败的窗口。
- dev 下单例活过热更新：改了池的配置、`prisma/columnPolicy.ts`、`prisma/createClient.ts` 里的中间件，或重新生成了契约之后，要重启 dev。

## 连接池

- 只在 `prisma/index.ts` 的 `createKunPrismaRuntime` 里建，别处不 `new pg.Pool`。一个进程一个池，最多 `KUN_DB_POOL_MAX` 条连接（整数 1~50，不设时 10）。
- 生产上的取值由 `ecosystem.config.cjs` 的预算算式给出，经 PM2 注入，盖过 `.env`；生产的 `.env` 不要写它。改实例数、预算或上限只改那里的常量，库的 `max_connections` 变了或同机多了项目要跟着改 `DB_CONNECTION_BUDGET`。算出来低于下限时 ecosystem 加载即抛错：去提高库的 `max_connections` 或另议连接复用层，不要硬压上限。
- 不经部署链起来的进程（`pm2 resurrect` 用了旧 dump、检出被切回旧的 ecosystem）拿不到这个变量，会悄悄退回 10。每个进程实际拿到的上限在启动日志 `config.ready` 的 `dbPoolMax` 里。
- 连接的 `application_name` 是 `kun:<PM2 app 名>:<实例号>`，不在 PM2 下的（金丝雀、dev、esno 脚本）是 `kun:pid:<进程号>`。看每个进程占了几条：

  ```sql
  SELECT application_name, state, count(*) FROM pg_stat_activity WHERE datname = current_database() GROUP BY 1, 2;
  ```

## 会话参数

- `ecosystem.config.cjs` 经 `PGOPTIONS` 给本站的连接带上 `client_connection_check_interval`、`jit=off`，web（连同金丝雀）另带 `statement_timeout=30000`；各自的理由与实测写在常量旁边。连接串里写了 `options` 会整个盖过它，生产的 `KUN_DATABASE_URL` 不要带。
- 到了 30 秒语句由库取消（57014），请求回 500。web 上要跑更久的操作拆成小批，不要调大这个数。
- 生产的 `postgresql.conf` 给所有连接设了 `statement_timeout = 30s`、`lock_timeout = 5s`、`idle_in_transaction_session_timeout = 30s` 与 `jit = off`（2026-12-26 实测）：cron、esno 脚本与 psql 在生产上同样受限，等锁超过 5 秒先被取消（55P03）。迁移执行器自己显式设语句与等锁两个时限。

## 跨层共享 client

- 跨层要用到的类（Prisma 拼条件与绑定参数的那几个，以及它的错误类）必须来自不被打包的外部包：`next.config.ts` 的 `serverExternalPackages` 列着 `@prisma/orm-*` 的四个运行时包，不要从名单里去掉。
- `prisma/index.ts` 加载时核对两层的 `SqlQueryError` 是同一个类，不是就抛错。不要删掉这条核对，也不要改成只记日志。
