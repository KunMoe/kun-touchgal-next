---
paths:
  - 'lint/**'
  - 'eslint.config.mjs'
  - 'eslint-suppressions.json'
---

# 维护 lint 规则

## 不等结果的 Promise 怎样写（写任何代码都适用）

- `await` 它；刻意不等的写 `void fn()`，会 reject 的再接 `.catch`（`@typescript-eslint/no-floating-promises`）。
- async 函数不交给不等它的位置（`forEach(async …)`、返回 `void` 的回调参数），Promise 不当条件（`if (!异步检查())`）（`@typescript-eslint/no-misused-promises`）。
- Prisma 的 `.all()`、`createAll` / `updateAll` / `deleteAll` 与 `query(…)` 例外：结果是惰性的，漏写 `await` 或写成 `void` 都根本不执行，而 mock 掉 prisma 的单测照样通过。要么 `await`，要么 `.toArray().catch(…)`，事务里只能 `await`（`kun-typed/no-idle-query`）。其余终结方法（`create`、`updateAndCount`、`first` 等）返回真正的 Promise，照前两条。

## 登记一条跨文件规则

- 逐条登记在 `lint/kunInvariants.mjs`，一条一个 `kun/inv-*`，写明理由与何时可以移除，并带能报错的 bad 样例，由 `lint/__tests__/kunInvariants.test.ts` 执行。
- 不要在 `eslint.config.mjs` 新增核心 `no-restricted-imports` / `no-restricted-syntax` 块：flat config 里同名规则带选项即整体替换，会静默关掉别处的禁令。
- 严重级别只有 error 与 off。

## 存量基线（`eslint-suppressions.json`）

- 新规则的存量违规要么清零，要么记入基线；基线只减不增。`kun/inv-layer-01` 不得有条目。
- 修掉存量违规、删除文件之后跑 `pnpm lint:prune`：不跑的话前者让 lint 以退出码 2 失败，后者有测试报出。
- 基线按路径记账，改名后旧额度不转移：新路径上的存量要么修掉，要么用 `eslint <新路径> --suppress-rule <规则>` 重新登记。

## 要类型信息的规则（`lint/kunTypeAware.mjs`）

- 一共五条：上面的两条 `@typescript-eslint`、`kun-typed/no-idle-query`、`kun-typed/no-whole-row`（有隐藏列的表整行读取，见 `database-queries.md`）与 `kun-typed/required-relation`（`kunRequired(…)` 只套外键非空的多对一关系，并且只写在 `.include('关系', (回调参数) => kunRequired(…))` 里）。
- `lint/kunInvariants.mjs` 里认 Prisma 调用的几条（定义里带 `enforce.prisma` 的）也按类型判断（`lint/prismaTypes.mjs`）：看调用落在哪张表、写入体的类型上有哪些列，链怎么拆、集合取什么别名、写入体先放进变量都看得见。
- 这五条不在配置里关，不写整段或整文件的 `eslint-disable`；逐行 disable 要带 `-- 原因`（`lint/__tests__/kunTypeAware.test.ts` 执法，并钉住它们对 `prisma`、`tx`、`KunTx` 与 `redis` 仍然报得出）。
- 类型解析不出来时规则不报，所以跑 lint 之前先 `pnpm prisma:generate`。
- 类型服务只认 `tsconfig.json` 收进来的文件，点目录里的 `.ts` 要先写进 `include`。
- 对磁盘上不存在的路径做 `lintText`（测试的样例）要追加 `kunWithoutTypeInfo`，否则解析直接失败。
- 它让全仓 lint 的内存峰值到约 3.7 GB，内存不到 16 GB 的机器加 `NODE_OPTIONS=--max-old-space-size=3072`。
- 新增类型感知规则之前先在全仓逐条测命中。实测的耗时、没有采用的三条规则与不能单独摘掉这一块的原因写在 `lint/kunTypeAware.mjs` 开头。
