---
paths:
  - 'server/identity/**'
  - 'validations/identifier.ts'
  - 'validations/reserved-username.server.ts'
  - 'validations/{auth,forgot,user}.ts'
  - 'validations/__tests__/{identifier,reserved-username}.test.ts'
  - 'constants/reserved-usernames.server.ts'
  - 'app/api/utils/emailCodeBrowser.ts'
  - 'app/api/utils/sendVerificationCodeEmail.ts'
  - 'app/api/utils/sendResetPasswordLinkEmail.ts'
  - 'app/api/utils/verifyVerificationCode.ts'
  - 'app/api/utils/__tests__/*VerificationCode*.ts'
  - 'app/api/auth/{login,register,send-register-code}/**'
  - 'app/api/auth/__tests__/**'
  - 'app/api/forgot/**'
  - 'app/api/user/setting/{email,username,send-reset-email-code}/**'
  - 'app/api/admin/user/**'
  - 'scripts/migrateReservedUsernames.ts'
---

# 登录标识符、查重与邮箱验证码

密码与 2FA 见 `auth-credentials.md`；邮件的版式与发送见 `mail.md`。

## 用户名还是邮箱

- 一个账号有两个登录标识符（`name`、`email`），登录框只有一个输入。「这一串是邮箱还是用户名」只由 `validations/identifier.ts` 判定，`isEmailShaped` 是「邮箱形态」的唯一定义。
- 登录调 `findUserForLogin(classifyLoginIdentifier(name))`：邮箱形态只查 `email` 列，用户名形态只查 `name` 列。不要写同时查两列的 `OR`（有人把名字改成别人的邮箱时会在两行之间二选一），也不要加「查不到邮箱再查 `name` 列」的回落。
- `raw` 只 trim、不小写：邮箱验证码的 Redis 键是裸邮箱，大小写只在数据库查询里折叠。
- 收新邮箱的四个入口（注册、改邮箱，以及它们各自的发码）的邮箱字段只用同一个文件的 `newEmailSchema`（另有 254 个字符的上限，因为 Redis 键里是邮箱本身），不要写回 `z.string().email()`。登录与找回密码不套它：那两处拿输入去找已有的账号，不拿它写键。

## 按名字、邮箱找人与查重

- 精确匹配一律经 `server/identity/lookup.ts`，模块之外的 user 读查询不按 `name` / `email` 精确匹配（`kun/inv-identity-02`；`@` 提及、后台按名搜索这类模糊搜索不在此列）。
- 查重用 `isUsernameTaken` / `isEmailTaken`，`exceptUid` 必填：改自己名字或邮箱的大小写时传自己，注册传 `null`。找回密码用 `findUserByEmailForReset`。
- 它们都是原生 SQL 的 `lower(列) = lower(输入)`，输入原样绑定，不转义也不预先小写。不要改用 `.ilike(exactPattern(…))`：ILIKE 用不上 btree 索引，每次顺扫全表（实测见 `lookup.ts` 文件头）。`server/identity/__tests__/userIdentifier.db.test.ts` 对这条语句做 EXPLAIN，必须走 `user_name_lower_key` / `user_email_lower_key`。
- 库里每列除了大小写敏感的 `@unique`，还有 `lower()` 表达式唯一索引（迁移 `0018`，Prisma 看不见，记在快照里）。预检与写入之间的并发窗口由它兜底，写入方接唯一约束的违例（`violations: { unique }`）。预检照留，它给出可读的提示。

## 取新名字

- 规则（保留词、不得为邮箱形态）只有 `server/identity/username.ts` 的 `newUsernameError`。注册、注册发码、自助改名经 `validations/reserved-username.server.ts` 的 refine 调它；管理端只在名字与原名不同时调，不要挂在 schema 上（会锁死存量账号）。
- 改名与登录框的用户名一侧都是「trim 后 1~17 个字符」，不套注册正则；注册仍用 `kunUsernameRegex`。

## 邮箱验证码：四道一起撑着，都不要拆

注册与改邮箱共用：`sendVerificationCodeEmail.ts` 发、`verifyVerificationCode.ts` 验、`emailCodeBrowser.ts` 管归属（都在 `app/api/utils/`，理由在各自的文件头）。码是 6 位数字，只有 10^6 种，强度不在位数，在下面四道。不要把校验改回「读出来比一下」，也不要在少了其中一道的前提下讨论位数。

1. **只认发起它的浏览器。** 发码时给浏览器种一个 HttpOnly 的随机值，Redis 里按「邮箱 + 验证码」记它的摘要，先于验证码写入。
   - 带不出这个值的请求不比对、也不计数，并且与「没有待验证的码」回同一句。归属不论有没有码都查一次，两种情形的往返次数相同，不让人探出某个地址有没有码在等。没有归属记录的码谁也用不了。
   - 每次发码换一个新的随机值，不沿用浏览器已有的；同一个浏览器里只有最近发出的那个码用得了。
2. **每个发出的验证码 5 次**（`EMAIL_CODE_MAX_ATTEMPTS`），用 `server/auth/attemptBudget.ts` 先预留、再比对、猜对结算。猜对不计数；次数用完这个码就作废，猜对也不认。
   - 校验通过不消费验证码，由路由在事情办成之后删。结算不要带 guard，带上会把验证码一并删掉。
   - 计数的键带着验证码的摘要，重新发码就是一份新的计数，发码处不用复位。验证码所在的键是预留时的 guard。
   - 窗口固定取 `EMAIL_CODE_TTL_SECONDS`，不要写 `expiresWithGuard`（取整后的 TTL 会让计数比验证码早到期）。不按 IP 分桶。
3. **发码的冷却是原子的。** 先占 IP、再占邮箱，各是一次 60 秒的 `setKvIfAbsent`，不要改回先查后写（并发的请求会一起通过）。邮箱的冷却键取小写，验证码自己的键仍是原样的邮箱。
4. **每个信箱每个站点日 10 个码**（`EMAIL_CODE_DAILY_SENDS`），注册与改邮箱共用一份，不按 IP 分桶。
   - 用 `reserveAttempt` 占，排在两条冷却之后、验证码生效之前；邮件到没到、码用没用上都算一个。
   - 键带站点日与小写邮箱的 sha256，不放邮箱本身（键要留 24 小时，长度不能跟着交进来的邮箱走）。
   - 计数失败就回「验证服务暂不可用」，不发码。

校验只走 `verifyVerificationCode`，它返回 `{ ok: true } | { ok: false, message }`，路由原样回 `message`，不自己写文案；计数写不进去时它不放行。

## 找回密码共用冷却

- 两个键 `limit:ip:` / `limit:email:` 与找回密码互相认，那边同样是先 IP 后邮箱的两次 `setKvIfAbsent`，也不要改回先查后写（`app/api/forgot/request/__tests__/route.redis.test.ts` 守护）。
- IP 的那条由 `app/api/forgot/request/route.ts` 在查人之前占，有没有这个账号都占。
- 邮箱的那条由 `sendResetPasswordLinkEmail.ts` 占，键取库里存的邮箱的小写，不拿请求里的邮箱写键（找回密码的邮箱字段没有长度上限）。

## 动验证码之前先算这笔账

- 盯着一个信箱猜，现在是一天 50 次，约 0.005% / 天、连续一年约 1.8%；没有第四道时是一天 7200 次，约 0.72%。OIDC 对账号的邮箱断言 `email_verified: true`（`lib/oidc/account.ts`），依据只有这个码。动位数、次数、当天名额或发码限速之前先算它。
- 第四道还把经本站往一个信箱灌的验证码邮件从每天 1440 封限到 10 封。上限按站点日计，跨 0 点可以在二十分钟里连着要到 20 个码。
- 已知并接受的代价：换浏览器、换设备或清了 cookie 要重新发码；别人可以替人把某个地址当天的名额发完（10 次人机验证，约十分钟），之后到站点日结束这个地址注册、改邮箱都收不到码。放宽或拆掉任何一道之前，两边一起看。
- IPv6 的冷却按单个地址计，`+标签` 与 Gmail 的点号写法算不同的地址，各有各的冷却与名额。验证码的键是裸邮箱，注册与改邮箱不分用途。
- 语义由 `app/api/utils/__tests__/` 下的 `verifyVerificationCode.redis.test.ts` 与 `sendVerificationCodeEmail.redis.test.ts` 在真 Redis 上守护：内存替身不模拟 guard、TTL 与 SET NX 的原子性。
