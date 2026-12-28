---
paths:
  - 'package.json'
  - 'pnpm-workspace.yaml'
  - 'pnpm-lock.yaml'
  - '.node-version'
  - 'tsconfig.json'
  - 'scripts/buildTypecheck.ts'
  - 'scripts/__tests__/buildTypecheck.test.ts'
  - '.github/workflows/**'
---

# Node、pnpm 与两份 TypeScript

## Node 与 pnpm

- 用 Node.js + pnpm，不按 Bun 项目处理。项目是 ESM（`"type": "module"`），TypeScript 运维脚本通过 `esno` 执行。
- Node 版本只在 `.node-version` 声明（线上与 CI 都取它，`package.json` 没有 `engines`）。换版本之后的 PM2 与 systemd 见 `deploy.md`。
- pnpm 版本由 `package.json` 的 `packageManager` 钉住（带 sha512），corepack 与 pnpm 11 都会自动换到这一版。要换用 `corepack use pnpm@<版本>`，主版本不跟着跨，锁文件应当不变。
- `pnpm audit` 只查项目依赖、不查 pnpm 自己：升级依赖时顺带核对 pnpm 的安全通告。
- `pnpm-workspace.yaml` 开着 `trustPolicy: no-downgrade`：某个版本的发布凭证比它之前发布的版本弱，安装就以 `ERR_PNPM_TRUST_DOWNGRADE` 失败，`--frozen-lockfile` 也查。
  - 遇到时先当成维护者账号被盗来查：发布时间、与上一版的逐文件差异、有没有安装脚本、有没有通告。
  - 确认只是换了发布方式，才往 `trustPolicyExclude` 加一条，写确切版本与理由。不写裸包名，也不为了过安装去掉这个设置。
- `overrides` 与 `allowBuilds` 里每一条留着的原因写在 `pnpm-workspace.yaml` 的注释里，删之前先读。

## 生成物不许手改

- `prisma/generated/`、`.next/standalone/`、发布根（检出旁边的 `<检出目录名>-releases/`）里的任何文件都不手改：改源 schema、路由、MDX 或构建脚本后重新生成。`types/api/routes.gen.ts` 由 `pnpm gen:api-routes` 生成。

## TypeScript

- strict、ESNext、bundler resolution、`noEmit`；别名 `~/*` 指向仓库根。
- 装了两份：`tsc` 是 TypeScript 7（别名 `@typescript/native`）；`typescript` 这个包名别名到 `@typescript/typescript6`（TypeScript 6 的编译器 API，命令行 `tsc6`，实际的编译器是它的依赖 `@typescript/old`）。后者给 typescript-eslint、`import ts from 'typescript'` 的测试、eslint-plugin-import 与 Next（读 tsconfig）用。
- 不要把 `typescript` 直接写成 7.x：7 的主入口没有旧编译器 API，typescript-eslint 的解析器加载时就抛错，lint 整个起不来。
- 类型检查以 TypeScript 7 为准：`pnpm typecheck` 与构建用的是同一个 `tsc`。`next build` 自带的那一遍在 `next.config.ts` 里关着（它按包名只找得到 `tsc6`），改由 `scripts/buildTypecheck.ts` 在它之前做：先 `next typegen`，再从头跑一遍 `tsc`。
- 构建只经 `pnpm build`。不要直接调 `next build`，也不要把这一步从 `build` 脚本里拿掉：少了它构建就不做任何类型检查（`scripts/__tests__/buildTypecheck.test.ts` 钉住）。`KUN_DEPLOY_BUILD_SKIP_CHECKS=true` 跳过的就是这一步，只给本地 A/B 用。
- `typecheck:ts6` 带 `--incremental false`，两个编译器不共用根目录的 `tsconfig.tsbuildinfo`，否则互相作废缓存。
- 编辑器用自带的 TypeScript 或官方的 TypeScript 7 扩展：`node_modules/.bin` 里没有 `tsserver`。

## `pnpm typecheck:ts6` 不要删

- 它不是第二份结论，是一道约束：不许用只有 TypeScript 7 认识的 lib API（探针里测到 `Promise.allKeyed`、`Promise.allSettledKeyed`、`Math.sumPrecise`、`Iterator.zip`、`Iterator.zipKeyed`、`Iterator.concat`、`JSON.rawJSON`、`JSON.isRawJSON`）。
- 带类型的 lint 规则读的是 TypeScript 6 的类型，这类代码在它眼里没有类型：`Promise.allKeyed(…)` 漏写 `await` 不报。前五个在 Node 26.15.1 上还不存在，调用即抛错，而构建的类型检查放得过它们。
- `pnpm deploy:build` 不看 CI 的结果，没过 CI 的版本不要发布。
- 反过来，只有 TypeScript 7 报的一类是分配式条件类型里类型参数的约束（7.1 查得更严）。

## 并回一份的前提

- 三件都成立：typescript-eslint 对 `typescript` 的对等依赖范围放开到 7（8.76.0 仍是 `<6.1.0`）、按语法树的测试移植到 7 的新 API（在 `typescript/ast` 等子路径下）、eslint-plugin-import 不再要旧 API（它拿不到时不报错，静默降级）。
- 并回或删掉 `typecheck:ts6` 之前，先确认运行的 Node 已经有上面那些 API，或把 `tsconfig.json` 的 `lib` 收窄到运行时实际有的。
