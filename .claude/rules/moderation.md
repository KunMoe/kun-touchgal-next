---
paths:
  - 'server/moderation/**'
  - 'server/tasks/moderationTask.ts'
  - 'server/tasks/__tests__/moderation*.ts'
  - 'lib/resilience/**'
  - 'constants/moderation.ts'
  - 'prisma/schema/moderation.prisma'
  - 'app/api/admin/moderation/**'
  - 'app/api/admin/setting/moderation/**'
  - 'app/api/admin/{comment,rating}/update.ts'
  - 'app/api/game/{comment,rating,resource}/{create,update}.ts'
  - 'app/api/user/setting/{avatar,bio,moderation-status}/**'
  - 'server/content/{comment,rating}/edit.ts'
  - 'app/admin/moderation/**'
  - 'components/admin/moderation/**'
---

# 内容审核：送审、失败归因、车道与 worker

内容的状态迁移命令见 `content-and-likes.md`；入口的频率预算见 `abuse-budgets.md`；作业的租约与关停见 `jobs.md`。

## 送审与在途上限（`server/moderation/submit.ts`）

- 送审分两段：第一段 `planTextModeration` / `preScreenMedia` 在写事务之前判定，第二段 `enqueueTextModeration` 在写内容行的同一个事务里入队。
- 第一段返回 `string` 即提交者的在途任务已到上限，调用点原样返回、什么都不写。返回类型带着它，新增的送审面不处理就编译不过。
- 上限是每个提交者 `MODERATION_MAX_PENDING_PER_USER`（10）条。只数 `dry_run = false` 的 `pending`：不数转人工的（不占 worker），灰度不挡人。有 `abuse.exempt` 能力的人（管理员）不受约束。
- 它限数量不限速率，不要换成入口的速率窗口：几个调用同时挂到 AI 超时、占满槽位时排空几乎停下，任何固定速率的窗口都可能高于排空速率。
- 它是先查后写，并发提交能一起越过上限。新建评论 / 评价的超出量由入口预算封顶（那一行是 `enforce` 才拦）；编辑（PUT）没有入口预算，超出量的上界是这个账号能同时编辑的内容数。
- 车道打开（含缺模型的地址或密钥）或 cron 进程停摆时，`pending` 只进不出，非管理员到上限后提交不了任何送审内容。用户报「提交不了」时先看车道与 worker。
- 任务按作者归属：管理员在前台编辑别人的内容、后台把转人工的任务重排回 `pending`，都记在作者名下。

## 任务指向的内容可能已经不在

- `moderation_task.content_id` 是软引用（指向哪张表由 `content_type` 决定，没有外键），由消费方自己解析。
- worker 认领之后、调模型之前经 `server/moderation/contentRef.ts` 的 `moderationContentExists` 查一次。内容已经不在就只删掉手上这一行、记 `moderation.orphan_task`、不调模型。探测出错按这条任务的内部失败记账。
- 裁决的拒绝通知与提交后的未读失效，只跟着迁移命令在行锁下实际迁移了的行走（`transitionComments` / `transitionRatings` / `transitionResources` 的返回值非空；头像与签名恒为真）。内容已删除或已离开待审核时，任务照常落定、不通知。
- 这个判据留在 `server/moderation/apply.ts`，不要挪进 `recordContentChanges` 按「待审 → 隐藏」推：管理员屏蔽待审评论也是这条迁移。
- 删除方按 id 清理未决任务的调用（`deletePendingModerationTasks` 等）照旧保留，两层叠加。

## 失败归因分三层，不要合并

### 一、范围在边界上定

- 调用依赖的地方（`ai.ts`，取待审头像与头像落地的 S3 调用点）用 `lib/resilience/failure.ts` 把失败说成带范围的 `DependencyFailure`。新增一种依赖调用，就在它的边界上分类。
- `transient` / `rate_limited` / `misconfigured` 对整条车道成立；`request` 是这一次调用自己的，含模型输出不合约定。
- worker 不从错误的样子去猜，没带范围的一律 `internal`。

### 二、车道熔断器（`breaker.ts`，文本 / 头像各一个，只活在 cron 进程里）

- 依赖类失败连续 3 次且跨 2 条不同任务才打开；401 / 403 / 404 与带 `Retry-After` 的 429 第一次就打开。每次开合记一条 `moderation.breaker`。
- 打开后到点只放一条探测，任何一次成功回到 closed。
- 探测取「还没失败过（`failure_kind` 为空）的任务里最新到的那一条」，队列里只剩失败过的任务时才按就绪时刻取。不要改成一律按就绪时刻：把车道打开的可能只是一波各有毛病的内容，探测会一条条落在它们身上，让暂停逐次翻倍、正常内容跟着等。
- 拿了探测名额的路径必须以回报成功 / 失败或 `releaseProbe()` 结束，失败回报时带上 `probe`（half_open 下只有探测的结果算数）。
- 处理函数在「车道的依赖都答复了」的那一刻调 `laneHealthy`：文本是模型给出裁决，头像要等落地的存储复制做完。在本地落定的任务（黑名单、缓存）不调。

### 三、记账（`accounting.ts` 的 `decideFailureAccounting`，唯一的一个纯函数）

- 按「记录这次失败之前」的车道状态归因：
  - 车道已打开或在探测：推迟到下一次探测，什么都不扣。
  - 车道闭合、依赖类失败（含把车道打开的那一次）：扣 `defer_count`，上限 `MODERATION_MAX_DEFERRALS`。
  - 车道闭合、内容自身的失败：扣 `retry`，上限 `MODERATION_MAX_RETRY`。
- 不要改成按「记录之后」的状态归因，也不要让依赖类失败不计数：只对某一条内容失败的依赖错误（只有它被网关 403、只有它超时）会永不消耗预算、反复把整条车道打开。
- 转人工经 `markTaskManual(id, { kind, reason })`，类别写 `failure_kind`（`MODERATION_FAILURE_KIND`），不复用 `reject_code`。裁决落定、重排、作废都要清它。

## 车道打开期间

- 这条车道的任务留在待审核，不认领也不转人工，恢复后自动消化。
- 模型的地址或密钥缺失同样是车道级的配置错误：不要靠删配置来「关审核」，那样队列会一直停着。只是没配某一类的模型名时不同，该类任务直接转人工（`ModerationConfigError`）。
- 系统性故障检测（没有任何成功的前提下，5 条不同任务以内容自身的失败收场）由 `MODERATION_SYSTEMATIC_DETECTION` 决定做什么。现值 `log`：只记一行 `systematic_suspected`，不打开车道。它分不清「模型整体坏了」与「连着来了几条模型答不好的内容」，改成 `enforce` 之前先看生产日志里它多久出现一次。
- 车道状态上报到 Redis 键 `moderation:health`（工作池开始时、运行期间每 30 秒、结束时）。`server/moderation/health.ts` 是这个键唯一的读写点，管理端只读它。

## 审核策略与裁决缓存（`policy.ts`）

- 裁决缓存键里是策略身份 `textId`（prompt 版本、文本模型、思考强度）。以后有新的维度会改变「同一段文本的裁决」，就并进去。
- worker 每一轮取任务时经 `loadModerationPolicy()` 读一次环境变量，`ai.ts` 不在调用点现读。

## worker 是连续工作池（`server/tasks/moderationTask.ts` 的 `runModerationPool`）

它在租约下运行，不按批设屏障。行为细节写在函数与常量的注释里，改它时守住这几条：

- `MODERATION_CONCURRENCY` 个槽位，有任务认领到并做完就取下一轮候选。每条车道取 2 倍槽位数，查询里排除在途任务的 id 与序列化键，探测的那一条先占槽位，其余按就绪时刻。同一个序列化键至多一条在途。
- 一轮的窗口被一个热点占着而还有空槽时，立即再取一轮，每次等待之间至多 `MODERATION_CONCURRENCY` 轮。没有可开始的任务而又有任务在途时，每 15 秒重新查看一次；两者都没有就返回，等下一拍（5 秒）。
- 只有「认领到并做完」算进展。一轮开始的任务都没认领到就结束这一轮池，不要改成「任务结束就唤醒」：认领与取候选的谓词哪天不一致，会按库的往返速度空转。
- 写库失败（认领、记账、转人工）或取候选出错时，暂停 15 秒不取新任务，在途的照常。不要改成「停到在途的全部结束」，那等于又加回了批次屏障。
- 关停的宽限期满时，在途的模型与存储调用经 `cancelSignal` 中止：清掉认领、留在待审核，不扣 `retry` / `defer_count`、不进熔断器。按 worker 自己的信号判，不看抛出的错误长什么样；调用超时（`AbortSignal.timeout`）仍是依赖类失败。
- 唯一还要证明的时长关系：单条任务最坏耗时（头像：取图 60 + AI 360 + 复制 2×60 秒）小于认领租约 `MODERATION_LEASE_SECONDS`。改任何一个超时都要重新核对。
