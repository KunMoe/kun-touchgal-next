---
paths:
  - '**/*.sql.test.ts'
  - '**/*.db.test.ts'
  - 'prisma/__tests__/**'
  - 'server/db/__tests__/**'
---

# 编译契约与真库用例

升级 `prisma`、`@prisma/*` 或 `pg` 之前先读这一份。

## 编译契约（不连库，随 `pnpm test` 运行）

- 守护「Prisma 把这种查询编译成什么 SQL」与「驱动把 PostgreSQL 的错误映射成什么」：`prisma/__tests__/compile-contract.test.ts`、`error-contract.test.ts` 与各站点的 `__tests__/*.sql.test.ts`。它们用录制客户端 `prisma/__tests__/support/sqlRecorder.ts`（真实的客户端，底下是不开 socket 的连接池），断言用 `support/sqlShape.ts` 的性质断言，不做 SQL 快照。
- 这是对第三方编译器输出的契约测试，是「不测试实现细节」的明示例外，不要当冗余删掉。
- 新写一处靠编译器输出才成立的代码（把 `updateAndCount` 返回的行数当 CAS、靠行锁子句排队、大小写不敏感的精确匹配）要配一份 `*.sql.test.ts`。
- 核对分页语句形状的用例经 `sqlShape.ts` 的 `pageQuery` 取里层那条。
- 升级之后必须全绿，并跑一遍真库用例。变红时先判断新的输出是否仍满足用例标题与 `sqlShape.ts` 注释写明的前提（例如守卫是否仍由 UPDATE 自己的 WHERE 在目标行上求值）：满足才改断言，不满足就改用到它的代码，不要机械地把断言改成新输出。

## 真库用例（`*.db.test.ts`）

- 应用层要靠数据库才成立的行为（条件更新在并发下由库重新判定、同一把行锁下的查询、唯一约束与回滚）用真 PostgreSQL 的用例守护。编译契约证明不了库拿到 SQL 之后怎么执行。
- 入口是 `server/db/__tests__/dbContract.ts`，只在设了 `KUN_DB_CONTRACT_URL` 时运行，只认回环地址，并要求 `user` 表为空。本机的开发库是生产数据的副本，绝不能指过去。收尾在 `afterAll` 里调 `closeDbContract`，用例自己拼的整段 SQL 经 `statementOf` 发出。
- 本地跑法（回放库容器的命令见 `database-schema.md`）：

  ```bash
  pnpm db:snapshot --check   # 把迁移回放进去
  KUN_DB_CONTRACT_URL=postgresql://postgres:kun@127.0.0.1:55433/postgres pnpm exec vitest run server/auth/__tests__/emailChange.db.test.ts
  ```

- 一次跑不止一个文件时加 `--no-file-parallelism`：各文件共用一个库，有的用例按库里正在等锁的会话数判断时机，同时起跑会互相干扰。
- 新增一个经这个入口的 `*.db.test.ts`，要把它加进 `.github/workflows/lint-check.yml` 里 `db-replay` 的「应用层的实库用例」清单，否则 CI 不会跑它。
- 迁移执行器自己的 `scripts/db/__tests__/runtime.db.test.ts` 是另一套，由 `KUN_DB_SCRATCH_URL` 控制，CI 用 `vitest run scripts/db` 按目录跑。

## 已有的真库契约

- 平铺的条件更新在并发下恰好一个命中：`app/api/user/status/check-in/__tests__/route.db.test.ts`
- 通告锁的重载、持有范围与取锁次序，聚合重算停在 game 行锁上：`server/db/__tests__/locks.db.test.ts`
- 已知逆序的两事务复现：`server/db/__tests__/lockOrder.db.test.ts`
- 分页改写取到的行与次序不变：`server/db/__tests__/offsetPage.db.test.ts`
- 收藏与三种点赞不取通告锁时的并发：`app/api/game/favorite/__tests__/route.db.test.ts`、`app/api/game/__tests__/like.db.test.ts`
- 发起私聊扣费的并发落败分支：`app/api/message/conversation/__tests__/service.db.test.ts`
- 标已读与发送、删除会话交错：`app/api/message/conversation/[id]/read/__tests__/route.db.test.ts`
- 录制客户端回放的错误字段与真库一致：`prisma/__tests__/pgErrorFixtures.db.test.ts`
