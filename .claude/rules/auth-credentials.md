---
paths:
  - 'server/auth/**'
  - 'lib/crypto/**'
  - 'validations/secondFactor.ts'
  - 'app/api/auth/{login,register,verify-2fa,check-temp-token}/**'
  - 'app/api/auth/_twoFactorChallenge.ts'
  - 'app/api/auth/__tests__/**'
  - 'app/api/utils/verify2FA.ts'
  - 'app/api/forgot/reset/**'
  - 'app/api/user/setting/{2fa,email,password}/**'
  - 'app/api/user/setting/__tests__/**'
  - 'app/api/admin/user/**'
  - 'scripts/encryptTotpSecrets.ts'
  - 'components/settings/user/{Password,TwoFactorAuth}.tsx'
---

# 凭据：二次验证、TOTP、密码哈希与 2FA 状态

写凭据列、刷新安全戳与吊销会话见 `auth-security-events.md`；会话见 `auth-session.md`；邮箱验证码见 `auth-identity.md`。

## 二次验证（step-up）

- 已登录用户改动账户安全属性（密码、邮箱、2FA）之前「再证明一次你是你」，只有一个入口：`server/auth/stepUp.ts` 的 `requireStepUp(uid, action, proof, ctx)`。哪种操作要哪些因子只写在 `STEP_UP_POLICY` 一张表里，新增一个敏感操作就是加一行，路由不自己决定验什么。
- 它的顺序固定为「预留尝试预算 → 读凭据 → 校验」，先密码后第二因子。它没有任何库写入，中间有 Redis 往返，不要放进事务里调。
- 路由必须把它排在任何「目标是否可用」的查询之前（改邮箱的查重排在前面，只凭会话就能探测一个邮箱注册没有）。只看账号自身状态或请求本身的检查（改邮箱的冷却预检、邮箱验证码）反过来排在它之前。
- 通过后拿到带品牌的 `StepUpPassed`，状态迁移函数（`twoFactorState.ts`、`emailChange.ts`）只收这个值。品牌防的是写错，不是安全边界。失败时把 `message` 原样回给客户端。
- 用备份码证明时，备份码在二次验证里只校验、不消费：收 `StepUpPassed` 的状态迁移函数在自己的事务里调 `consumeStepUpBackupCode`，变更没做成备份码就还在（只有 10 个，用它的人多半已经没有身份验证器）。TOTP 的时间步则当场登记。
- 「吊销其它会话」刻意不进表：它是保护性动作，也是预算被会话窃取者耗尽时的逃生口。

## TOTP 与备份码（`server/auth/secondFactor.ts`）

- 第二因子只经它校验，它是全仓唯一导入 `time2fa` 的文件（`kun/inv-auth-01`）。固定接受前后各一个时间步，命中的时间步按用户登记 120 秒，登录与设置页共用这份登记，同一个码只认一次。
- 下面几个只做校验与消费、不带尝试预算，路由里不要裸调：
  - `verifyPassword` 只许在 `server/auth/**` 与登录路由里导入（`kun/inv-auth-02`）。
  - `checkTotp` 与 `consumeTwoFactorBackupCode` 只许在 `server/auth/**` 与登录第二步的路由里导入（`kun/inv-auth-03`）。
- TOTP 种子加密落库（AES-256-GCM，`lib/crypto/secretBox.ts`，与 OIDC `client_secret` 同一种信封）。seal 只在 `createTotpKey`（返回给用户看的明文 `secret` 与落库的 `stored`），open 只在 `checkTotp`，调用方一律传库里存的原值。
- 没有 `gcm:` 前缀的存量明文照样能校验，由 `scripts/encryptTotpSecrets.ts` 回填：默认只预演，`--apply` 才写库，以读到的明文为条件逐行写。

### KEK（`KUN_TWO_FACTOR_SECRET_ENC_KEY`）

- 必须离线备份。密文不带密钥编号，不支持轮换；丢失或改动之后，已加密的种子全部校验不了（存量明文不受影响）。
- 不要与 `OIDC_SECRET_ENC_KEY` 取同一个值：两个 KEK 的派生方式相同。
- 种子加密的那一版是 2FA 的回滚下限：回滚到它之前，那之后新绑定的用户（回填之后是全部 2FA 用户）TOTP 校验会报错，只能用备份码登录或由管理员关闭 2FA。

## 尝试预算

- 凭据的尝试预算在 `server/auth/attemptBudget.ts`，语义是「先原子预留、再校验、成功后结算」，不要改成先查、失败再加（会被并发绕过）。计数脚本是 `server/abuse/windowCounter.ts` 那一份，不另写。
- 维度在 `server/auth/budgets.ts`，按「被猜的秘密 × 入口面」分桶。登录与设置页不共桶，不要合并：否则持被窃会话的人能在设置页烧光受害者的登录额度。
- Redis 异常一律 fail-closed，回「验证服务暂不可用」，不放行。

## 密码哈希（`server/auth/algorithm.ts`）

- 只在这里算，用 Node 自带的 `crypto.argon2`（argon2id，在 libuv 线程池里算，与 sharp、文件读写共用 `ecosystem.config.cjs` 的 `UV_THREADPOOL_SIZE`）。不要换回纯 JS 实现：一次约 86 ms 都在主线程上。
- `nonce` 传的是盐的 hex 字符串本身，不是解码后的 16 字节：存量哈希都是这样算的，改了全站旧密码都验不过。
- `server/auth/__tests__/algorithm.test.ts` 用替换之前的实现算出的已知向量守护现行与旧格式两组参数，不要拿新实现的输出更新期望值。

## 2FA 三列与改邮箱的状态

- `enable_2fa`、`two_factor_secret`、`two_factor_backup` 的写入只在 `server/auth/twoFactorState.ts`（逐个消费备份码在 `twoFactorBackupCode.ts`）。一律是带前置状态的条件更新，守卫平铺在 `where` 里，命中 0 行就是状态已被别的请求改了。
- 自助改邮箱走 `server/auth/emailChange.ts` 的台账（`user_email_change`，一行一次变更）。24 小时冷却（已撤销的也算）与以旧邮箱为条件的更新在同一个事务、同一把 user 行锁之下，发往旧邮箱的撤销链接靠它在有效期内始终可用。
- 改邮箱的提醒信在写库之前先发往旧邮箱，发不出去就不改。管理员在后台改邮箱不写台账。
- 台账的时间列由应用以 JS `Date` 写入，不设库默认值。
- `server/auth/**` 不反向导入 `~/app/**`：发提醒信、验邮箱验证码、吊销会话留在路由那一层。
