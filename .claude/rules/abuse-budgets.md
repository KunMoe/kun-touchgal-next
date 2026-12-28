---
paths:
  - 'server/abuse/**'
  - 'server/auth/attemptBudget.ts'
  - 'server/content/comment/publish.ts'
  - 'app/api/utils/kunRoute.ts'
  - 'app/api/edit/{bangumi,dlsite,steam,vndb}/**'
  - 'app/api/edit/__tests__/externalFetchAuth.test.ts'
  - 'app/api/game/{comment,feedback,moyu,rating}/**'
  - 'app/api/message/conversation/**'
---

# 写入口的频率预算

管的是会让别人承担成本的写入口：评论、评价、举报、反馈、私信、外部抓取、鲲补丁（moyu）上游。凭据类的尝试预算见 `auth-credentials.md`；送审任务的在途上限见 `moderation.md`。

## 给入口加预算

- 策略只在 `server/abuse/policies.ts` 一张表：每行若干个 `uid` / `global` 窗口、豁免能力、`observe` 或 `enforce`。取值与依据写在各行注释里。新行先写 `observe`，看过统计再改 `enforce`。
- 入口在 `kunRoute` 的 `abuse` 字段里声明策略名。
- 要按成本计、或只在部分分支计的，在属主处直接调 `server/abuse/budget.ts` 的 `reserveAbuseBudget` / `kunAbuseGate`，现有两处：
  - 提及按真正新增的收件人数扣，在 `server/content/comment/publish.ts`，即时发布与审核通过后的补发都经过它。
  - moyu 只在缓存未命中、真要打上游时扣全站窗口（`app/api/game/moyu/service.ts`）。
- `upstream.*` 只有全站窗口，不豁免任何人。`server/abuse/__tests__/policies.test.ts` 要求每行至少被引用一次。
- 失败取向是放行：Redis 出错记 warn 照常放行（凭据预算才 fail-closed）。
- 超限以 200 加「操作过于频繁, 请 N 分钟后再试」回给用户，全站窗口的文案是「当前使用的人太多」。等待时间取所有装不下的 enforce 窗口里剩余最久的那个。

## 观察与止损

- 统计在 Redis 的 hash `abuse:stats:<策略>:<UTC 日期>`（`total` / `exceeded`，留 8 天）。`exceeded` 就是这一行切到 `enforce` 之后会多拒的次数。
- 线上止损不用重新构建：`SET kun:touchgal:abuse:override:<策略> off`（不带 TTL），这行既不检查也不计数。

## 计数脚本（`server/abuse/windowCounter.ts`）

- 计数 Lua 全仓只有这一份，`server/auth/attemptBudget.ts` 也是它的封装，不要再写第二份。
- 一次请求的几行在同一次 EVAL 里先全检、后全计：任何一行 `enforce` 的窗口装不下就整次拒绝，哪行都不计。
- `observe` 的行装不下照常放行，但这一行的窗口一个都不加，只记进当日统计；被拒的请求只记在拒绝它的那几行上。这样观察行的计数器与 `enforce` 之后走得一样，`exceeded` 才可信。

## 测试

- 声明了 `abuse` 的路由，测试里要 `vi.mock('~/server/abuse/budget')`。单测连不上 Redis（`vitest.config.ts` 的 `test.env` 所致），不 mock 的话门按放行处理，测试照样绿，但预算这一步没有被测到。
