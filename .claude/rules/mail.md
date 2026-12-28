---
paths:
  - 'server/mail/**'
  - 'server/tasks/mailCampaignTask.ts'
  - 'server/tasks/__tests__/mailCampaignTask.test.ts'
  - 'constants/admin.ts'
  - 'constants/email/**'
  - 'prisma/schema/mail.prisma'
  - 'middleware/_csrf.ts'
  - 'app/api/admin/mail/**'
  - 'app/api/auth/email-notice/**'
  - 'app/api/user/setting/email/_emailChange.ts'
  - 'app/api/user/setting/email-notice/**'
  - 'app/api/utils/sendResetPasswordLinkEmail.ts'
  - 'app/api/utils/sendVerificationCodeEmail.ts'
  - 'app/admin/email/**'
  - 'app/auth/email-notice/**'
  - 'components/admin/email/**'
  - 'components/auth/email-notice/**'
---

# 邮件：群发、退订与版式

验证码的强度与发码限速见 `auth-identity.md`；安全通知何时发、发给谁见 `auth-security-events.md`。

## 群发是一个持久化的任务（`server/mail/campaign.ts`）

- `POST /api/admin/mail` 只调 `createCampaign` 建一行 `mail_campaign`，毫秒级返回，请求里不发信。
- 建任务在事务里先取通告锁 `lockAdvisory(tx, 'mailCampaign', 0)`，再查后插：同一时刻至多一条 `sending` / `paused` 的任务。
- 收件范围在创建时定格为 `user.id <= max_user_id`。取它与估计人数要扫 user 表，放在事务之外，不压在通告锁里。
- 发信在 cron 进程里：`server/tasks/mailCampaignTask.ts` 每分钟调一次 `runCampaignStep`，沿 user 主键按 `cursor_user_id` 一批批推进。进度只存在任务行里，超时、部署、进程被杀都只是下一拍接着发。

### 投递语义（改 `runCampaignStep` 之前先读它的文件头）

- 至少一次：先发出一批、再推进游标，崩溃时重复的上界是一批。不要改成先推进后发送，那样同样的崩溃会让一批人永远收不到。
- 推进游标的条件更新（`id`、`status = 'sending'`、`cursor_user_id` 等于发这一批之前的游标）同时是进度落库、取消检测与重叠防护，命中 0 行就停。
- 每一批发出之前还有一次同样守卫的认领（只刷新 `updated`）：两批之间到来的取消在这里就被看到；库写不进去时它抛错、这一批不发，否则发得出去、记不下来，每一拍都会把同一批人重发一遍。
- 一批发出途中任务被取消时，这一批补记到已取消的任务行上（同样带游标守卫，只记一次）。
- 收尾、暂停、取消、继续同样是带前置状态的条件 `updateAndCount`。不要在这个文件之外写 `mail_campaign` 的 `status` 或游标。
- 这些守卫必须平铺在 UPDATE 自己的 WHERE 里，由 `server/mail/__tests__/campaign.sql.test.ts` 与真库上的 `campaign.db.test.ts` 守着。

### 自动暂停

- 一批里失败的比例达到 `MAIL_CAMPAIGN_PAUSE_FAILURE_RATIO`（一半）就自动暂停在这一批之前，不推进游标、不计数，由超级管理员在后台「继续发送」或取消。没有它，中继宕机时游标会越过全体收件人、把他们全记成失败后宣告完成。
- 继续时这一批整批重发，已经收到的人会再收到一封（上界一批），换来的是失败的人不被跳过。不要改回「暂停时照样推进」。
- 不足半批的尾批不判暂停：一两个固定失败的地址就能占到一半，判了任务永远发不完。
- 没到比例的失败只记数、不重发（没有逐人的台账）。

### 站点地址与节奏

- 任务行记着发起它的站点地址（`site_origin`），`runCampaignStep` 只推进本站发起的任务：这张表会随数据库的副本去到开发 / 测试环境，一条 `sending` 的任务不能在那里接着给真实用户发信。带过来的任务在后台标为「本站不会推进」，但仍挡着新任务，要先取消它。
- 节奏常量是 `constants/admin.ts` 的 `MAIL_CAMPAIGN_*`。验证码与重置密码邮件走同一个中继，调高批量或调低批间隔之前先确认中继的承受能力。
- 「一拍的预算 + 批间隔 + 单封邮件的超时 < 一分钟」由 `server/tasks/__tests__/mailCampaignTask.test.ts` 钉住。

## 群发的模板（`constants/email/campaign.ts`）

- 模板函数收槽位对象。标题与正文（`titleHtml` / `contentHtml`）是超级管理员写的受信 HTML，原样插入，不做任何占位符替换。
- 新增模板就是在 `CAMPAIGN_TEMPLATES` 里加一项，`adminSendEmailSchema` 的枚举随之更新。
- 后台的预览与实际发出的邮件调同一个 `renderCampaignEmail`，不要在组件里另拼一份。

## 退订

- 每个收件人不同的只有退订链接：`server/mail/unsubscribeToken.ts` 用 `KUN_EMAIL_UNSUBSCRIBE_SECRET` 对 uid 做 HMAC，形如 `/auth/email-notice?u=<uid>&t=<令牌>`。它不过期、不写 Redis、不带邮箱；换密钥则已发出的链接全部失效。认不出的旧链接回「退订链接无效」。
- 群发另带一键退订头（RFC 8058，`createUnsubscribeHeaders`，经 `sendKunEmail` 的 `headers` 交给中继）：`List-Unsubscribe` 指向 `/api/auth/email-notice/one-click`，由邮箱服务商的服务器代收件人 POST。所以这个接口：
  - 在 `middleware/_csrf.ts` 的豁免表里，凭证只有地址里的令牌。
  - 不重定向，链接无效回 400，不按站内约定以 200 回文案：对方只看状态码。
  - GET 只转到退订页、不退订：扫描器会预取链接。
- 这两个头不要加到验证码等事务邮件上，地址也不要改成退订页（它不收 POST）。
- Cloudflare 必须放行这个路径的 POST（`decision-making/7.edge-security-contract.md` 第二部分⑨）。

## 版式（`constants/email/layout.ts`）

- 全部邮件（验证码、重置密码、邮箱变更提醒、账号安全通知、两份群发）共用外壳 `renderKunEmail({ title, body, footer })`。正文由 `kunEmailHeading` / `kunEmailEyebrow` / `kunEmailText` / `kunEmailCode` / `kunEmailButton` / `kunEmailNotYou` 自上而下拼成，虚线下面的落款用 `kunEmailFootnote`。模板只决定这封邮件说什么，不另写整份 HTML，也不自己写带样式的标签。
- 积木收的是可以直接放进 HTML 的片段，不替调用方转义：验证码、链接、邮箱这类动态值由模板先过 `escapeHtml`。
- 安全类邮件的结尾只写通用的「不是您本人操作?」，不带请求的 IP 与时间（所有者裁定）。验证码邮件的主题带验证码。

改外壳或积木时：

- 版式用 table 与行内样式，不用 class 与 flex；`<style>` 里只放丢了只会退化的规则；按钮的留白是同色边框而不是 padding。各条对应哪个客户端的限制写在文件头。
- logo 取 `public/apple-touch-icon.png`：桌面版 Outlook 不显示 WebP，这个文件不要删，也不要换成别的格式。
- 给桌面版 Outlook 的东西都在条件注释里：`<head>` 里一条 `!important` 的字体规则（它不沿字体栈回落），与正文外面一层 600px 的外套表。往字体规则里加标签时不要加 `code`，验证码的等宽字体就写在 `<code>` 上。这些写法出自资料，没有在真机上看过。
- 没有邮件客户端的测试层，`constants/email/__tests__/layout.test.ts` 只钉住结构上的约束。改版式之后把几封邮件渲染出来，在浏览器（宽屏与 375 宽）里看一遍。
