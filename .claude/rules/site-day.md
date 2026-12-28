---
paths:
  - 'utils/time.ts'
  - 'server/tasks/resetDailyTask.ts'
  - 'server/tasks/__tests__/resetDailyTask*.ts'
  - 'utils/dailyQuota.ts'
  - 'app/api/utils/imageQuota.ts'
  - 'app/api/user/status/**'
  - 'app/api/admin/moderation/stats/**'
  - 'server/auth/sessionCache.ts'
  - 'store/userStore.ts'
  - 'types/api/session.ts'
  - 'components/game/resource/publish/{PublishResource.tsx,uploadQuotaView.ts}'
---

# 站点日、每日重置、每日额度与 UserState 的形状

## 「今天」

- 只有 `utils/time.ts` 的站点日一个定义（固定 UTC+8，不随进程的时区变）。不要写 `setHours(0, 0, 0, 0)` 一类按宿主时区算的日界线。
- `getKunSiteDayKey(at)` 给 YYYYMMDD 的整数，能比先后，不能相减算天数；「明天」用 `getKunSiteDayKey(at + 一天的毫秒数)` 求。`getKunSiteDayStart(at)` 给这一天 0 点的时刻。

## 每日重置（`server/tasks/resetDailyTask.ts` 的 `runDailyResetIfDue`）

- user 的三列日计数（`daily_check_in` / `daily_image_count` / `daily_upload_size`）自己不带日期，它们属于哪一天记在 `admin_setting` 的 `daily_reset_day` 这一行（日戳，jsonb 的整数）。
- 它是电平触发的：每分钟一拍，日戳落后于今天就在一个事务里「以读到的旧值为条件推进日戳 → 清零」，提交之后失效全部会话缓存。错过 0 点只是晚一拍。
- 不要改成下面这些写法：
  - 不要改回 `0 0 * * *` 的边沿触发：错过那一拍就丢掉一整天。
  - 不要把推进日戳与清零拆到两个事务里：清零失败而日戳已前进，这一天就再也不清了。
  - 不要给它配租约或 Redis 标记键：同一个站点日至多清零一次，由推进日戳的条件更新保证。
  - 不要把清零的那条 `updateAndCount` 导出去单独调。
- 语句形状由 `resetDailyTask.sql.test.ts` 钉住，并发与回滚在 `resetDailyTask.db.test.ts`。
- 日戳用不了时只记下今天、不清零：没有这一行、值不是整数、或比明天还新。日戳恰好是明天时不动它，也不再清一次。理由与代价在函数注释里。
- 补跑的清零会把当天 0 点到补跑之间的用量一并抹掉，签到过的人当天能再签一次。只在 cron 停机跨过 0 点的日子出现，是已知的代价。
- 事务的 60 秒时限不打断正在等 user 行锁的语句；没能提交的那一次整个回滚，下一拍重来。

### 运维

- 日戳动了才记 `job.daily_reset`（`outcome` 是 `seeded` / `reset` / `lost-race`）。`from` 不是 `day` 的前一天，说明这之间没有一次清零成功过。日戳的值不对劲时记 `job.daily_reset_stamp`（`problem` 是 `invalid` / `future` / `ahead`）。
- 手工补一次重置，把日戳改成昨天，值必须是 jsonb 的整数：`UPDATE admin_setting SET value = to_jsonb(20261204) WHERE key = 'daily_reset_day'`。写成日期字符串会被当成坏值改回今天，不清零。
- 回滚到没有这套机制的旧构建之后再发布新构建（部署链自己的自动换回也算），先执行 `DELETE FROM admin_setting WHERE key = 'daily_reset_day'`，否则当天多清一次。

## 每日额度

- 读侧以 `KunDailyQuota { used, limit }` 成对下发（`utils/dailyQuota.ts`，会话里是 `UserState.dailyUploadMb`）。剩余量由 `getKunQuotaRemaining` 推出、不单独下发，客户端不写上限的字面量。
- 发布资源弹窗的两行说明与进度出自纯函数 `components/game/resource/publish/uploadQuotaView.ts`，只在有对象存储权限的分支里读额度。
- 弹窗里的已用量取自会话快照，同一个文档里上传之后、跨过 0 点之后都不会自己更新。
- 服务端的限额文案由常量派生：`constants/resource.ts` 的 `RESOURCE_DAILY_UPLOAD_LIMIT_ERROR`、`app/api/utils/imageQuota.ts` 的 `DAILY_IMAGE_QUOTA_EXHAUSTED`。

## `UserState` 换字段形状时，两处一起改

发布与回滚期间，新旧构建同时在用同一个 Redis、同一份 localStorage。漏了哪一处，就会把缺字段的用户交给页面。

- `server/auth/sessionCache.ts`：`USER_SESSION_SHAPE` 加一（会话快照的键带着它，新旧构建互不读对方的条目），`parseCachedUserSession` 的守卫跟着核新字段。
- `store/userStore.ts`：持久化的 `version` 加一。
  - `migrate` 只接它认识的旧版本，原样交给 `merge`；不认识的版本抛出去，不要回 `{}`，那会把内存里的访客按这一版的版本号写回去。
  - 形状的规整写在 `readKunStoredUser`，`merge` 每次读回都调它：版本号对、形状却旧的存储也读得到。
- 发布时还开着的旧标签页拿到新形状的用户，用到被换掉的字段的界面要刷新才恢复。
- 会话镜像由谁写见 `client-session.md`；会话缓存的失效见 `auth-session.md`。
