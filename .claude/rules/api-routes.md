---
paths:
  - 'app/api/**/*.ts'
  - 'app/oidc/**/route.ts'
  - 'validations/**'
  - 'proxy.ts'
  - 'middleware/**'
  - 'lib/http/readBody.ts'
  - 'constants/bodyBudget.ts'
  - 'utils/text/unicode.ts'
---

# API 路由与入参

出入参怎样推给前端见 `api-contract.md`；能力、`KunActor` 与可见性见 `viewer-and-permissions.md`；会话的三态见 `auth-session.md`；与 Cloudflare / nginx 的分工见 `edge-security.md`。

## 入口定义

- 每个导出的 HTTP 方法写成 `export const GET = kunRoute.get({ auth, capability?, input?, handler })`（`app/api/utils/kunRoute.ts`）。参数是行内对象字面量，`auth` / `capability` / `order` / `form` 是字面量（`kun/inv-route-01`）。
- `auth` 必填：
  - `public`：不读会话，没有 `actor`，handler 里也不建视角上下文。
  - `optional`：读会话，游客也放行，`actor` 可为 `null`。
  - `user`：拦游客，可再加一项 `capability`。
- 身份一律取 handler 的 `actor`，不再调 `verifyHeaderCookie(req)`。
- 对游客开放的入口（`public` 与 `optional`）要在 `app/api/__tests__/routeManifest.test.ts` 的 `GUEST_ACCESS` 里逐条写理由。声明一变，访问清单快照 `__snapshots__/routeManifest.txt` 随之更新，一起提交。
- 默认先解析后鉴权。`order: 'auth-first'` 只给裁定过的表单（现有启用与关闭两步验证两处），新入口不用。
- 动态段用 `params`，multipart 用 `form: true`。`legacyDeny` 只保留迁移前就有的拒绝文案，只减不增。
- 只给 `auth: 'user'` 的两个字段：`abuse` 声明扣哪几行频率预算（见 `abuse-budgets.md`），`audit` 声明记在哪些管理审计动作名下（见 `admin-audit.md`）。
- 让已登录用户改密码、邮箱或 2FA 的入口先过 `requireStepUp`（`auth-credentials.md`）；写 user 的凭据与权限列只经 `applyKunCredentialChange`，提交后调 `finishKunSecurityEvent`（`auth-security-events.md`）。
- handler 体保持薄：查询、事务与 DTO 转换放同目录的 `service.ts`、HTTP 动词文件或共享 helper。
- 增删 `route.ts` 之后跑 `pnpm gen:api-routes` 并提交。

## 返回值

- handler 返回中文字符串就是业务错误，以 200 回出；返回对象即 JSON；要状态码或 cookie 时返回 `NextResponse`，原样透传。
- 不要假设业务错误都有非 2xx 状态。会用非 2xx 的是：CSRF 拒绝（403）、部分认证路径（401）、会话不可用时 `auth: 'user'` 的入口与 2FA 状态（503）、2FA 临时令牌检查读不到 challenge 时（503）。
- 前端的出参类型从 handler 推导，所以不要把 handler 或它直接返回的 service 的返回类型注成 `Promise<Response>`、`KunRouteResult` 或不带类型参数的 `NextResponse`（出参会被抹成 `unknown` / `object`）。返回 `NextResponse.json(x)` 时出参取 `x` 的类型。`types/api/__tests__/contract.test.ts` 报。
- 出参里不带裸 `Date`，见 `content-and-likes.md` 的 `KunIsoDate`。

## 校验

- 新增 API 或表单先复用或补充 `validations/*.ts`，把 schema 交给 `kunRoute` 的 `input`（内部按方法调 `kunParseGetQuery`、`kunParsePostBody`、`kunParsePutBody`、`kunParseDeleteQuery`、`kunParseFormData`）。页面读取器用 `utils/actions/safeParseSchema.ts`。
- 校验失败要回别的形状、或要按 query 分支解析的入口不写 `input`，在 handler 里自己调 `kunParse*`：返回 `T | string`，string 是校验失败的错误消息。
- 数值入参（ID、页码、每页数量、计数、评分、角色与状态）一律用 `validations/primitives.ts` 的 `kunId(label)`、`kunPage()`、`kunLimit(max)`、`kunInt(min, max, 文案)`。确实允许小数、又不落 Int 列的字段才用 `kunNumber`（现在只有跳转延时）。别处不写 `z.coerce.number`（`kun/inv-value-01`）：小数交给 Int 列请求回 500，之前的守卫与 Redis 键已经用原值跑过一遍。
- ID 上界取 int4 的类型边界 `constants/db-limits.ts` 的 `INT4_MAX`（逗号串批量 ID 的解析器同样用它），不取业务上限。
- schema 的每个键都要推得出 `z.input`：`z.coerce.*` 带类型参数（照 `kunId` 的写法），`z.preprocess` 的回调参数标注类型，布尔开关用 `z.boolean()`、不用 `z.coerce.boolean`（它把 `'false'` 当成 `true`）。推成 `unknown` 的键由 `types/api/__tests__/contract.test.ts` 报。
- 写进 jsonb 列（审核任务载荷、申诉载荷、`admin_setting.value`）的用户字符串，在写入处过 `utils/text/unicode.ts` 的 `toWellFormedDeep`（或逐字段 `toWellFormed()`）：孤立代理会让 PostgreSQL 拒收整条写入。varchar / text 列不用处理。
- 会进 jsonb、Meilisearch 请求体或 URI 的字符串按码点截断（`sliceCodePoints`），不用 `.slice`。

维护校验层本身时：

- 原语只传 `{ message }`（与 `{ error }` 同传会抛错），`<number>` 泛型不能删，理由在 `primitives.ts` 的文件头。
- 服务端的解析入口（五个 `kunParse*` 与 `safeParseSchema`）给没写文案的约束套 `validations/errorMap.ts` 的中文兜底，每条一行并去重；schema 与检查自带的文案优先。客户端的 `zodResolver` 与直接 `safeParse` 没有接它。
- 升级 zod 后 `validations/__tests__/zod-contract.test.ts` 变红时，先判断新语义下原语、错误映射与送审截断是否仍成立，不要机械改断言。

## 读请求体

- 只经 `lib/http/readBody.ts` 的 `kunReadBody(req, maxBytes)`。别处不调 `req` 的 `json()`、`formData()`、`arrayBuffer()`、`text()`、`blob()`，也不读 `body`（`kun/inv-body-01`）。
- 预算取值只在 `constants/bodyBudget.ts` 的 `KUN_BODY_BUDGET`，写在 `kunRoute` 的 `maxBytes`：JSON 不写时取 `json`（1 MiB），`form: true` 的 multipart 没有默认值，不写编译不过。
- 不写 `input` 的入口类型上不收 `maxBytes`，在 handler 里把 `{ maxBytes }` 交给 `kunParsePostBody` / `kunParsePutBody`（不传取默认），要原始字节的直接调 `kunReadBody`。
- 超预算、截断、读失败、multipart 格式不对都以 200 回中文文案；预算之内的坏 JSON 归一为 `null` 交给 schema。例外是 OIDC 桥：超出回 413，读失败回 400（`lib/oidc/webToNode.ts`）。
- 单张图片的上限 `KUN_IMAGE_MAX_BYTES` 由 `validations/file.ts` 与图片入口的预算共用。
- 每次拒绝记一条 `body.rejected`（warn），出现误拒就调大那个入口的预算。

## `proxy.ts` 与请求体的克隆

- `proxy.ts` 对 `/api` 下全部写方法（含 `/api/upload/*`）做 CSRF 检查。豁免只有 `middleware/_csrf.ts` 里的两条：撤销邮箱变更 `/api/user/setting/email/revert` 与群发邮件的一键退订 `/api/auth/email-notice/one-click`，都凭邮件里带出去的令牌、不读会话。
- 它还对 `/admin`、`/user`、`/edit` 做登录保护。`proxy.ts` 的 `matcher` 与 `middleware/auth.ts` 的 `protectedPaths` 两处一起改。
- 命中 matcher 的写请求，Next 在交给 handler 之前就收完整段请求体，并截断在 10 MiB（`KUN_PROXY_BODY_CLONE_LIMIT`）。缓冲发生在鉴权之前，不要为了收更大的上传调大它；入口的预算省下的只是之后的解析。
- 所以封面加原图（`imagePair`）的实际上限仍是 10 MiB。真要收更大的两张图，得先把 CSRF 移出 proxy、收窄 matcher。
