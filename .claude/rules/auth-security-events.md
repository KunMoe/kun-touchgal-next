---
paths:
  - 'server/auth/securityEvents.ts'
  - 'server/auth/securityStamp.ts'
  - 'server/auth/{session,sessionCache,emailChange,twoFactorState}.ts'
  - 'server/auth/__tests__/security*.ts'
  - 'server/account/deleteAccount.ts'
  - 'server/mail/securityNotice.ts'
  - 'server/mail/__tests__/securityNotice.test.ts'
  - 'constants/email/security-notice.ts'
  - 'lib/oidc/account.ts'
  - 'app/api/auth/{login,verify-2fa}/**'
  - 'app/api/forgot/reset/**'
  - 'app/api/user/setting/{2fa,email,password,session}/**'
  - 'app/api/user/setting/__tests__/**'
  - 'app/api/user/session/**'
  - 'app/api/admin/user/**'
  - 'app/api/admin/creator/**'
  - 'scripts/migrateReservedUsernames.ts'
  - 'components/settings/user/{AccountSecuritySettings,Email,LoginSessions,TwoFactorAuth}.tsx'
---

# 账号安全事件：写凭据列、安全戳与吊销会话

改动之前怎样证明身份见 `auth-credentials.md`；会话的签发与解析见 `auth-session.md`。

## 策略只在一张表

- 账号安全事件（改密、重置、改邮箱、2FA 变更、后台改号、退出其它设备、删号等）与它们的策略只写在 `server/auth/securityEvents.ts` 的 `KUN_SECURITY_POLICY`。新增一种账号事件就是加一行。每个事件定四件事：
  - `bumpStamp`：是否刷新安全戳。
  - `current`：发起变更的当前会话怎么办。`revoke` 登出，`keep` 保留（刷新了戳就重签），`none` 没有当前会话。
  - `redis`：提交之后删哪些会话，`all` / `others` / `none`。
  - `notify`：要不要发信告诉本人。
- 路由不自己删会话键，也不自己发通知。`deleteKunToken` 与 `deleteOtherKunTokenSessions` 只许在 `server/auth/**` 里导入（`kun/inv-auth-05`）；只登出一个会话的 `deleteKunTokenSession` 不受限。

## 写凭据的两步

1. 写 `user` 表的凭据与权限列（`password`、`email`、`enable_2fa`、`two_factor_secret`、`two_factor_backup`、`role`、`status`、`security_stamp`）一律经 `applyKunCredentialChange(db, { uid, event, data, where })`（`kun/inv-auth-04` 按写入体的类型拦，变量、展开与嵌套写都看得见）。
   - 它是平铺 `where` 的 `updateAndCount`，前置条件写在 `where` 里，可以在事务里调。策略要求时安全戳写在同一个 `data` 里。
   - 保留并重签当前会话的事件（`current: 'keep'` 且刷新戳）还必须传 `currentStamp: tokenStampOf(payload)`。这个请求通过鉴权之后戳若已被别处刷新（重置密码、另一台设备退出其它设备），写入命中 0 行，不能接着删别人的会话再把自己重签回来。
2. 提交之后调 `finishKunSecurityEvent(uid, event, { current, stamp })`，`current` 是路由拿到的会话 payload。
   - 返回的 `currentLost` 表示重签时当前会话已被别处吊销（cookie 已清）。「退出其它设备」据此回「登录状态已变化」；改邮箱与开关 2FA 的变更已经生效，照常回成功。
   - 不刷新安全戳的事件（后台改权、封禁、删号等）只靠删 Redis 键吊销，所以它删键失败照常往外抛。

## 收尾内部的先后（改 `finishKunSecurityEvent` 时）

- 重签排在失效鉴权缓存与删其它会话之前，不要调换：缓存一失效，同一浏览器的并发请求就读到新戳，存储里若仍是旧令牌，解析器会把这个该保留的会话删掉。
- 重签抛错时，后两步照样做完再抛出。
- 重签只覆盖仍然存在的会话（`replaceKvIfExists`），不把已经被吊销的会话写回来。
- 安排通知信排在吊销之前，不要挪到后面：吊销抛错（请求回 500）时信照发。

## 安全戳（`user.security_stamp`）

- 站点令牌带签发时读到的戳 `cs`（毫秒），解析时必须与库里的值相等，不等就删掉这个会话。
- 2FA 临时令牌同样带 `cs`，第二步与它自己读到的那一行比。
- OIDC 令牌带不了自定义版本：`lib/oidc/account.ts` 的 `findAccount` 按最初签发时刻（refresh token 的 `iiat`，其余 `iat`）早于戳就不给身份。
- 库里的 `null` 与不带 `cs` 的存量令牌都按 0 处理。鉴权缓存（`AuthUserCache`）带 `securityStamp`，缺这个字段的旧条目当作未命中。
- 比较结果是否生效由 `server/auth/securityStamp.ts` 的 `KUN_SECURITY_STAMP_MODE` 决定。现为 `enforce`：不一致就拒绝，并记 `auth.security_stamp_mismatch`。出现误登出时改回 `shadow`（只记日志、照常放行）单独发布即可退回。

## 告诉本人的信

- `notify` 为 `true` 的事件由 `finishKunSecurityEvent` 经 `server/mail/securityNotice.ts` 的 `scheduleSecurityNotice` 发。文案在 `constants/email/security-notice.ts`，它的键与 `notify` 按类型对账，多一个少一个都编译不过。
- 信放在 Next 的 `after(…)` 里：应答发完才查收件人、发信，发不出去只记 `email.send_failed`，不影响这次变更的结果。
- `after` 只能在请求里用，所以脚本与定时作业不能对 `notify` 为 `true` 的事件调 `finishKunSecurityEvent`。
- 收件地址默认取账号当前的邮箱。变更本身改了邮箱的，必须把变更之前的地址传给 `noticeEmail`（后台改用户就是这样）。
- 改邮箱的 `notify` 为 `false`：它另有带撤销链接的提醒信，由路由在写库之前先发。
- 单测里 `after` 在请求之外会抛错：路由用例把 `next/server` 的 `after` 换成 `app/api/user/setting/__tests__/_credentialFakes.ts` 的 `fakes.after`，应答回来之后调 `fakes.after.run()` 再断言邮件。

## 设置页的「登录会话」

- 列表按 `AccountSecuritySettings` 持有的刷新序号重读：设置页里会登出其它设备的操作（`redis: 'others'` 的事件）在成功分支调 `onOthersSignedOut` 推进它，新增这类操作照做。
- 单条撤销遇到早已失效的会话不算失败，接口回 `revoked: false`，页面据此关掉弹窗、整份重读。
