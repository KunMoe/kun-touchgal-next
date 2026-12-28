---
paths:
  - '**/__tests__/**'
  - 'vitest.config.ts'
  - '.github/workflows/lint-check.yml'
---

# 测试

真 PostgreSQL 用例与编译契约见 `database-tests.md`；mock `~/prisma/index` 的写法见 `database-queries.md`；断言日志见 `logging.md`。

## 放哪里、怎样跑

- Vitest 只发现 `**/__tests__/**/*.test.ts`，测试与实现同目录。不用 `.spec.ts`，不放仓库外。
- 改完先跑对应的文件：`pnpm test <路径>`（路径前不加 `--`，加了会跑全量），再跑 `pnpm typecheck`。共享服务、事务或 CI 相关的改动跑全量 `pnpm test`；路由、Next 配置、Prisma 或 standalone 的改动再跑 `pnpm build`。
- 完整的基线等同 CI 的 `lint` job（`.github/workflows/lint-check.yml`）：复制 `.env.example`、安装 → `pnpm prisma:generate` → `pnpm lint` → `pnpm typecheck` → `pnpm typecheck:ts6` → `pnpm test`。
- 用例与钩子的超时在 `vitest.config.ts` 统一为 30 秒，新用例不必各自写。超时只兜卡死，要守耗时就写断言。

## 怎样写

- 用 `describe` / `it` / `expect`，`vi.hoisted` + `vi.mock` 隔离 Prisma、Next、认证、缓存、S3 与搜索。fixture 通常内联，`beforeEach` 重置并设置确定性返回值。
- `vi.mock` 的目标写字面量，模块改名或搬走时一起改（守护见 `module-boundaries.md`）。
- API 测试覆盖成功路径和业务错误字符串，不测试源码文本或实现细节。
- 事务测试验证可观察的结果，以及取锁、提交、回滚、重试的先后。`server/content` 的命令测试用 `server/db/__tests__/recordingTransaction.ts`：读取必须先配置，没配就抛错。入口测试要么同样用它端到端跑，要么在命令层 mock。

## `vitest.config.ts` 的别名与 `test.env`

- `server-only` 指到空模块，测试可以直接加载写了 `import 'server-only'` 的模块。
- `REDIS_HOST` / `REDIS_PORT` 定成 `127.0.0.1:0`，单测连不上任何真 Redis，没 mock 的 Redis 调用当场失败、走各自的降级路径。不要删：否则没 mock 的用例会把缓存键写进开发 Redis。
- 带访问器的几组环境变量（JWT、2FA、Cap、发信、图床）有一份摆设值做基线；用例要别的值用 `vi.stubEnv` 盖掉，`unstubAllEnvs` 之后回到基线。数据库、S3 不在基线里：连真库的用例靠真值。

## 真 Redis 契约（`*.redis.test.ts`）

- 新增或改写 Lua 脚本必须配这类用例：mock 掉 `~/lib/redis` 的测试证明不了脚本语义。
- 只在设了 `KUN_REDIS_CONTRACT_URL` 时运行，CI 的 `redis-contract` job 执行。入口 `lib/__tests__/redisContract.ts` 只认回环地址；用例不清库，只读写自己造的键（主体 id 取 int4 之外的随机数）。

  ```bash
  docker run --rm -d --name kun-redis-contract -p 127.0.0.1:56379:6379 redis:8.0-alpine
  KUN_REDIS_CONTRACT_URL=redis://127.0.0.1:56379 pnpm exec vitest run redis.test
  ```

## 不要声称没做过的验证

- 真库与真 Redis 的用例在默认的 `pnpm test` 里整组跳过，全量通过不等于它们跑过。
- 没有全局 setup 文件、浏览器 / E2E runner、DOM 测试层，也没有覆盖率配置与门槛；快照只有路由访问清单一份（`app/api/__tests__/__snapshots__/routeManifest.txt`）。覆盖率、端到端或真库验证，没单独实际执行就不要说做过。
