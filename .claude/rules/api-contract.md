---
paths:
  - 'components/**/*.{ts,tsx}'
  - 'hooks/**'
  - 'store/**'
  - 'types/api/**'
  - 'utils/kunFetch.ts'
  - 'utils/kunErrorHandler.ts'
  - 'utils/vndb.ts'
  - 'scripts/api/**'
---

# 前端调用内部 API（kunFetch）

服务端怎样写入口与 schema 见 `api-routes.md`；列表的取数与刷新见 `client-lists.md`。

## 调用

- 客户端访问内部 API 一律走 `utils/kunFetch.ts` 的 `kunFetchGet` / `kunFetchPost` / `kunFetchPut` / `kunFetchDelete` / `kunFetchFormData`（自带 `credentials: 'include'` 与 CSRF 要的 `X-Requested-With` 头），不手写重复的 `fetch`。
- 地址是字面量时不写类型实参（`kun/inv-api-01`）：出入参从那个路由的 handler 与 schema 推导。地址拼错、方法不对、入参不符、漏传必填项、JSON 与 multipart 用混都编译不过。
- 地址是几个字面量的联合（`cond ? '/a' : '/b'`）时编译不过，拆成两次调用。
- 动态地址（带插值的模板字符串、变量）自己写 `<T>`，写成带动态段的路由键推出的 `KunApiOut<'GET', '/message/conversation/[id]'>`，不手抄形状（按配置取地址的 `GameTermEditor` 是仅剩的例外）。不写 `<T>` 就是 `unknown`。
- 组件里要写入参的类型用 `KunApiQuery<'GET', '/admin/appeal'>` / `KunApiBody<'POST', …>`（`types/api/contract.ts`），不另抄 schema。

## 失败

- `kunFetch` 不为请求失败抛异常：断网、非 2xx、应答不是 JSON 与业务失败一样，都是 `string` 返回值，返回类型是 `T | string`。新代码不必为请求失败包 `try/catch`。
- 只写一条失败分支：`kunErrorHandler(res, callback)` 或 `typeof res === 'string'`。只有成功才该做的事（关弹窗、清表单、清选中、改本地状态）放在成功分支里，不放在判断之外。
- 返回值不得以语句形式丢弃（`kun/inv-fetch-01`）。确实不看结果的写 `void kunFetchXxx(...)` 并注明原因。
- 只有必须分清「请求没有得到 2xx 应答」与「处理器以 200 拒绝了」的站点（登出、2FA 临时令牌检查、输入中静默的自动搜索）才用 `isKunTransportFailure(res)`，其余调用点不拿它分支。它不是类型谓词，判断之后仍要按字符串收窄。

## 维护推导本身

- `types/api/routes.gen.ts` 由 `pnpm gen:api-routes` 生成，不手改；增删 `route.ts` 之后重新生成并提交（陈旧由 `types/api/__tests__/routes-gen.test.ts` 报）。它只写整句 `import type`，写成 `typeof import()` 会被客户端 bundle 守护当成值边。
- `types/api/contract.ts` 推出三样东西，运行期什么都不做、不校验出参：
  - `KunApiOut`：成功体去掉字符串，换算成 JSON 往返之后的形状（`Date` 是字符串）。
  - `KunApiBody`：schema 的 `z.input`。
  - `KunApiQuery`：同上，但值只能是 `string | number`，`undefined` 会被拼成字面的 `'undefined'`。
- 服务端（`app/api`、`server`、`lib`、`middleware`、`prisma`、`utils/actions`）不导入这两个模块（`kun/inv-api-02`），否则 tsc 报 TS7022，而且报在离导入很远的 handler 上。
- `KunDynamicPath` 只收非字面量的 string，不要放宽成 `string`：重载解析会让宽松的签名先接住字面量，路径校验整个失效。
- 推不出出参的端点登记在 `types/api/__tests__/contract.test.ts`。新冒出来一条，或出参前 6 层里出现 `any`，它就红：先查那个 handler 的返回类型注解（见 `api-routes.md`）。
- `kunFetch` 自己造的失败文案不能是合法 JSON：`kunErrorHandler` 先对字符串 `JSON.parse`，抛异常才原样展示。非 2xx 的文案一律以 `(HTTP 状态码)` 结尾，`isKunTransportFailure` 靠它认。
