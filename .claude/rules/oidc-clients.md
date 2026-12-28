---
paths:
  - 'validations/oidc.ts'
  - 'validations/__tests__/oidc.test.ts'
  - 'constants/oidc.ts'
  - 'config/oidc.ts'
  - 'types/api/oidc.ts'
  - 'prisma/schema/oidc.prisma'
  - 'lib/oidc/**'
  - 'app/api/admin/oidc/**'
  - 'app/admin/oidc/**'
  - 'components/admin/oidc/**'
  - 'scripts/generateOidcJwks.ts'
  - 'scripts/__tests__/generateOidcJwks.test.ts'
  - 'scripts/seedOidcTestClient.ts'
  - 'scripts/oidcE2eFlow.ts'
---

# OIDC 依赖方应用

后台 `/admin/oidc`，表 `oidc_client`。授权端点在会话不可用时怎样回答、依赖方发起的登出见 `auth-session.md`；OIDC 令牌怎样随安全戳失效见 `auth-security-events.md`。

## 元数据校验

- 校验在 `validations/oidc.ts`：回调与登出回调只收 https（本机回环地址放行 http）且不带 `#`；scope 与授权类型取 `constants/oidc.ts` 的枚举，后台表单也从它取。
- 上游到载入客户端时才校验，不合规的表现是后台显示保存成功、这个客户端的登录却全部中断。「后台存得进去的，上游一定载得出来」由 `lib/oidc/__tests__/client.provider.test.ts` 拿本站真实的 provider 配置核对，放宽校验或加 scope 之前先在那里加用例。

## `client_secret`

- 明文只在创建与 `POST /api/admin/oidc/reset-secret` 的应答里各出现一次。它是隐藏列，读取规则见 `database-queries.md`。
- 重置只换这一列，`client_id` 不变。旧密钥在提交时失效，没有并存期；审计动作是 `oidc_client.reset_secret`，不带密钥。

## 身份声明（`lib/oidc/account.ts`）

- `profile` 声明是用户主页的网址（OpenID Connect 的定义），不要改回个人简介。
- `email_verified: true` 的依据只有站内的邮箱验证码，动验证码的强度之前先看 `auth-identity.md` 末尾的那笔账。

## 密钥生成（`scripts/generateOidcJwks.ts`）

- 签名密钥、cookie 密钥与 KEK 各判各的，已有值的不动。不要合并成一个条件：缺一个就连带换掉另外两个，会让已签发的 ID Token 验不过、库里的 `client_secret` 解不开。
- KEK `OIDC_SECRET_ENC_KEY` 不要与 `KUN_TWO_FACTOR_SECRET_ENC_KEY` 取同一个值。
