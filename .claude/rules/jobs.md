---
paths:
  - 'server/jobs/**'
  - 'server/cron.ts'
  - 'server/__tests__/cron.test.ts'
  - 'server/tasks/**'
  - 'server/storage/s3Outbox.ts'
  - 'server/search/sync.ts'
  - 'instrumentation.ts'
  - 'ecosystem.config.cjs'
  - 'scripts/release/pm2.ts'
---

# 定时作业、租约与关停

每日重置见 `site-day.md`；审核的连续工作池见 `moderation.md`；群发邮件见 `mail.md`；搜索出箱与对账见 `search-index.md`；删除写出箱见 `storage-uploads.md`。

## 新增一个作业

- 任务文件导出 `defineScheduledJob` 的 spec，登记在 `server/cron.ts` 的 `KUN_JOBS`。不要在任务文件里调 `cron.createTask`，import 任务文件时也不建定时器。节拍、进程内防重叠、完成与失败的日志由 `server/jobs/registry.ts` 的 `startJobRuntime` 统一做。
- cron 表达式按 `KUN_JOB_TIMEZONE`（`Asia/Singapore`，UTC+8）算，与进程的 TZ 无关。改它就是改这些作业在几点跑；每日重置不看它。
- 作业只在 `KUN_ENABLE_CRON=true` 的 Node 进程里跑（`instrumentation.ts`）。生产由 PM2 分成普通 web worker 与单个 cron worker。
- 需要跨进程互斥的，在 spec 里写 `lease`。既跑在 cron 又跑在请求进程或命令行里的函数（两个出箱的 drain、计数刷新），在函数里直接调 `withJobLease`。
- 每个工作单元（一行、一批、一条任务）之前看 `ctx.signal`，已中止就停下；做完一个工作单元调一次 `ctx.progress()`（直接拿租约的用 `lease.progress`）。
- 作业里的外部调用必须有上界。现有的取值：
  - Meilisearch 30 秒，审核 AI 360 秒，群发每封邮件 15 秒。
  - S3 连接 5 秒，连上后 60 秒没有数据即超时，SDK 默认最多试 3 次，删除出箱的一次请求最坏约 3 分钟；审核里的 S3 调用另有 60 秒总时限。
  - PG 语句由库端的 `statement_timeout` 取消（见 `database-pool.md`），没有设 `query_timeout`；要加，先在生产上确认最长的合法查询。连接被黑洞掉时靠 TCP keepalive 报错，约 11 分钟。
- 「每个时间槽只做一次」不要用带 TTL 的 Redis 标记键来记：生产是 volatile-lfu，键会被驱逐，驱逐即重做；Redis 出错的那一拍则整槽丢掉。把「做到哪一槽了」记成库里的一行，以它为条件更新，像每日重置那样。

## 租约（`server/jobs/lease.ts` 的 `withJobLease`）

- 它是 Redis 锁加心跳，每 TTL/3 续一次。续租时锁已不是自己的、或连续两次续不上，就中止 `lease.signal` 并记 `job.lease_lost`。
- TTL（默认 60 秒）只决定进程死后多久别人能接手，与作业耗时无关。不要给单个作业手选「大于最坏耗时」的 TTL，也不要在循环里续锁。
- 没有 fencing：锁键丢失到心跳发现之间（至多 TTL/3）可能有两个持有者，作业的正确性不能只靠租约。搜索出箱靠 seq 与对账，审核靠 `picked_at` 认领。
- 停滞看门狗：超过 `stallMs`（默认 10 分钟）没有 `progress()` 就停止续租、释放锁、中止 `signal`。不报进度的作业从拿到锁算起，`stallMs` 就是它能持有的最长时间，所以新加的长作业要么按工作单元报进度，要么放宽 `stallMs`。
- 看门狗只放开锁，卡住的那次调用本身还卡着，不能代替外部调用自己的超时。

## 看日志

- `job.finished` 带耗时 `ms`，每个作业每 10 分钟至多一行，`suppressed` 是这期间又完成的次数，可以当心跳看。
- 跳过的一拍、抛出 signal 原因的、返回时已被叫停的都不记完成。自己在 `run` 里抢锁的作业（两个出箱 drain 与计数刷新），锁被占时照样算一次正常完成。

## 关停

- 只有 cron 进程设 `NEXT_MANUAL_SIG_HANDLE`（`ecosystem.config.cjs`），信号由 `server/cron.ts` 的 `handleKunJobShutdownSignals` 接。web 进程不能设它：设了 Next 收到信号不会先关 HTTP。
- 监听信号用 `process.on`，不要改成 `once`（理由在函数注释里）。关停期间再收到信号立即退出。
- 顺序是：停节拍并中止 `ctx.signal` → 等在途作业最多 `KUN_JOB_SHUTDOWN_GRACE_MS`（20 秒）→ 中止 `ctx.cancelSignal`（审核放弃在途的模型与存储调用、清掉认领）→ 留 `JOB_CANCEL_SETTLE_MS`（5 秒）收尾 → 退出。
- cron 进程的 `kill_timeout`（30 秒）必须大于这两段之和，否则 PM2 先发 SIGKILL。它与上一条的环境变量由 `server/__tests__/cron.test.ts` 钉住。
- 对账被叫停时这一次什么都不入箱：扫了一半的结果会把没扫到的都算成多余。每日重置不看 `signal`，它是一个事务，随进程退出由库回滚。
- cron 进程里由审核落库触发的搜索出箱 kick 不受作业层跟踪：退出时它若正在写，`search:outbox:lock` 最多残留 60 秒，数据上无害。

## 部署时停进程

- `scripts/release/pm2.ts` 的 `stopAll` 先单独删 cron 进程、再 `pnpm stop`。只跑后者会并发删两个进程、等两者都退出，cron 的宽限期就叠进了 web 的停机窗口。
- `ecosystem.config.cjs` 的改动要 `pm2 delete` 之后重新 start 才生效，`deploy:build` 本来就是这样做的。
- 按 pm2 6 的源码：删除一个已不在列表里的 app 会静默跳过、退出码 0；`pm2 delete` 没有调用超时，一直等到进程退出或 `kill_timeout` 之后的 SIGKILL。
