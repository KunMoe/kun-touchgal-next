---
paths:
  - 'server/auth/session*.ts'
  - 'server/auth/__tests__/session*.ts'
  - 'server/auth/jwtEdge.ts'
  - 'server/auth/cookieOptions.ts'
  - 'server/viewer/**'
  - 'utils/actions/verifyHeaderCookie.ts'
  - 'middleware/**'
  - 'proxy.ts'
  - 'app/api/utils/kunRoute.ts'
  - 'app/api/auth/{login,register,verify-2fa}/**'
  - 'app/api/user/session/**'
  - 'app/api/user/status/**'
  - 'app/api/user/setting/session/**'
  - 'app/api/user/setting/2fa/**'
  - 'app/oidc/**'
  - 'lib/oidc/policy.ts'
  - 'lib/oidc/siteLogout.ts'
  - 'lib/oidc/__tests__/{policy,siteLogout}*.ts'
---

# 站点会话：签发、解析与登出

凭据怎样校验、改了凭据之后吊销哪些会话，见 `auth-credentials.md`；请求视角见 `viewer-and-permissions.md`；浏览器里的会话镜像见 `client-session.md`。

## 签发

- 站点令牌是 JWT，cookie 名 `kun-touchgal-token`。服务端的签发与解析只在 `server/auth/session.ts`；proxy 用 `server/auth/jwtEdge.ts`，它只验签，不能当作「已登录」。路由从 `kunRoute` 的 `actor` 取身份，不自己解析 cookie。
- 凭据校验通过之后建会话一律调 `establishKunSession(subject, ctx)`：它签发令牌（带 `auth_time`），一次写入 token、会话元数据与会话缓存版本键，写 cookie，记登录时间，并拒绝封禁的账号。
- `subject` 必须是校验凭据时读到的那一行，不要重新读一遍：读完之后凭据被改了的，签出的令牌要对不上安全戳。
- 登录、注册、2FA 第二步回给客户端的 `UserState` 一律取自 `getUserStatus`（`app/api/user/status/service.ts`），不在路由里手写映射。
- 脚本与测试要一个会话令牌用 `mintKunSessionToken(uid)`。会话缓存在 `server/auth/sessionCache.ts`。

## 解析是三态

- 解析一律经 `resolveKunSiteSession(token)`，返回三态之一：
  - `authenticated`。
  - `anonymous`：令牌不成立、Redis 已答复但对不上、库里查无此人或已封禁。
  - `unavailable`：验签之后 Redis 或库抛错。
- 三态按抛错的位置判定，不按错误类型。它原样带进请求视角（`ViewerContext` 的 `session()`）。
- 授权一侧（`viewer()` / `visibility()` / `listView()`、`verifyHeaderCookie`、OIDC 的判定点）只认 `authenticated`，后两者都按游客；`unavailable` 永远换不来授权。

## 会话不可用时怎样回答

「未登录」只能出自正面证据，没拿到答复不是一种答复。所以对外把 `unavailable` 说出来的地方都不回 200 的否定；HTTP 接口回 503，客户端的 `kunFetch` 把非 2xx 当作请求没有得到应答。

- `GET /api/user/session`：`unavailable` 回 503，顶栏保留登录态；`anonymous` 回 401，顶栏才清登录态。
- `auth: 'user'` 的入口由 `kunRoute` 回 503「会话服务暂时不可用」，不回「用户未登录」。它经 `viewerSessionOfRequest` 读这个请求已经解析出的结论，不再解析一遍。
- `auth: 'optional'` 的入口与页面照旧按游客降级。例外是拿游客的答案回答「访客本人的事实」的入口：在 handler 里没有 `actor` 时先调 `kunSessionUnavailableResponse(req)`。新增这类入口照做，现有两处：
  - `GET /api/user/setting/2fa/status` 回它给的 503，不拿「未启用」作答。
  - OIDC 同意页的 POST 是原生表单提交，据此 303 回同意页并提示再点一次，不以 `login_required` 结束这次授权。
- `auth: 'public'` 的入口不解析会话，在那里调 `kunSessionUnavailableResponse` 恒为 `null`。
- 会话解析出来之后，handler 自己遇到的 Redis / 库故障不在此列，照旧是 500。
- 「用户未登录」本身仍是 200 的业务错误，不要改成 401（登出把它当作已登出）。

## OIDC 授权端点（`lib/oidc/policy.ts` 的 `checkSiteSession`）

- `unavailable` 时照旧要求登录交互，不凭旧会话放行，并记 `auth.session_unavailable`（`source: 'oidc'`）。
- 只有依赖方不许弹交互（`prompt=none`）时，从 Check 里抛 `temporarily_unavailable`，不回 `login_required`：做静默续期的依赖方会据此认定这边已经登出。
- 这个抛错先于同一个请求里别的检查的结论（`max_age`、`id_token_hint`、缺同意），依赖方重试时才拿到那些答案。只有局部故障走得到这里，整个 Redis 或库不可用时上游在更早的地方就失败了（它自己的 500 页，不回依赖方）。
- 回给依赖方的 `error_description` 用 ASCII 的固定串（RFC 6749）。

## 登出

- `POST /api/user/status/logout` 是 `auth: 'public'`，不经会话解析，会话服务不可用时这台设备也退得出去。不要改回 `auth: 'user'`。
- 带来的 cookie 一律清掉。验签成立才去吊销，而且只吊销这张令牌自己：`deleteKunTokenSessionIfCurrent` 只在存着的就是它时才删，同一个会话重签之前的旧令牌踢不掉重签之后的会话。
- 吊销没得到 Redis 的答复时记 `auth.session_revoke_failed`，应答带 `revokeConfirmed: false`。意思是「没能确认」：超时的命令可能在恢复之后才被执行，也可能没发出去。头像菜单据此不说「成功登出」。
- 依赖方发起的登出（`lib/oidc/siteLogout.ts`）是同一个取舍、同一个吊销函数。
- 这两处都不要改回只看会话键在不在的 `deleteKunTokenSession`：它只留给「登录会话」里按会话 id 撤销的入口，那里的调用者已经过了会话解析。
