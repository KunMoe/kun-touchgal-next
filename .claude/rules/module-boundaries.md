---
paths:
  - 'server/**/*.ts'
  - 'lib/**/*.ts'
  - 'middleware/**/*.ts'
  - 'proxy.ts'
  - '__tests__/importGraph.ts'
  - '__tests__/client-bundle-boundary.test.ts'
  - '__tests__/vi-mock-targets.test.ts'
---

# 模块放哪里、谁能导入谁

## 依赖方向

- `app/` 是传输层。`app/` 之外的一切源码（`server/`、`lib/`、`middleware/`、`utils/`、`components/`、`hooks/`、`store/`、`scripts/`、`migration/`、`proxy.ts`、`instrumentation.ts` 等）不得值导入 `app/**`：静态导入、转出与 `import()` 都算，纯类型导入与测试除外（`kun/inv-layer-01`，零豁免）。规则按说明符的写法认，绕着写的路径与拼出来的 `import()` 它看不到。
- `app/` 内部的流向（页面读取器 → `app/api/**/service.ts`）不受限制。
- 没有 DI 容器：服务直接导入 `prisma`、Redis / S3 client。只有事务范围需要传播时才传事务客户端，不新增单实现接口或工厂；`kunRoute` 是包住 handler 的高阶函数，不是注入点。

## 把代码搬出 `app/`

一段服务端代码要被 cron 任务、审核 worker、proxy、脚本或别的 `server/` 模块复用时：

- 放 `server/<域>/`，不带领域的基础设施放 `lib/`。连同它在 `app/` 里值导入的模块一起搬。
- 同一次改动里改完全部导入方与 `vi.mock` 的目标，不在旧路径留 re-export：`vi.mock` 按解析后的模块匹配，留着垫片时写在旧路径上的 mock 照样通过，却拦不住走新路径的源码。
- 搬到 `server/` 的不写 `import 'server-only'`：其中一部分被 `scripts/` 经 esno 导入，那个包一导入就抛错。`server/` 整个目录由下面的守护拦。
- 搬到 `lib/` 的，核对守护的名单（`SERVER_ONLY_DIRS` / `SERVER_ONLY_FILES`）里有它：`lib/` 不是整个都在名单里。

## 两道沿 import 图走的守护（随 `pnpm test` 运行）

- `__tests__/client-bundle-boundary.test.ts`：从 `components/` 与 `app/` 下第一条语句是 `'use client'` 的文件出发，沿值导入做传递闭包，任意深度触达只在服务端运行的模块即红并打印链路；整句 `import type` 不算。拼出来的说明符它看不到。
- `__tests__/vi-mock-targets.test.ts`：`vi.mock` / `vi.doMock` / `vi.unmock` / `vi.doUnmock` 的目标必须是字面量，指向仓库内部的都要解析得到文件（tsc 不检查这个字符串）。目标存在、被测代码却根本不导入它的 mock，它看不出来。
- 两者共用 `__tests__/importGraph.ts` 的解析。服务端图里的界面组件另有一道，见 `ui-usage.md`。
