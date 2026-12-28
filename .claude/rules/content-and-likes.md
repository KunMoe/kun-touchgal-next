---
paths:
  - 'server/content/**'
  - 'server/admin/**'
  - 'server/moderation/apply.ts'
  - 'app/api/game/{comment,rating,resource,favorite}/**'
  - 'app/api/game/_like.ts'
  - 'app/api/admin/{comment,rating,resource,resource-apply,report,appeal}/**'
  - 'app/api/user/appeal/**'
  - 'app/api/{resource,home}/service.ts'
  - 'app/api/**/_dto.ts'
  - 'components/game/{comment,rating,resource}/**'
  - 'components/game/header/button/favorite/**'
  - 'validations/game.ts'
  - 'utils/isoDate.ts'
  - 'utils/pageMetadata.ts'
  - 'types/date.ts'
---

# 评论、评价、资源：删除与状态、DTO、点赞与收藏

可见性与「谁能动」的规则表在 `utils/content/policy.ts`；取锁顺序见 `transactions-and-locks.md`；失效哪些缓存见 `cache.md`；内容的纯文本见 `content-text.md`。

## 删除与 status

- 三张内容表（`game_comment`、`game_rating`、`game_resource`）的物理删除与 `status` 写入只出现在 `server/content/**`（`kun/inv-content-05`、`kun/inv-content-06`）。
- 入口只做三件事：
  - 算出数据形状的守卫（`statusIn`、`ownerUid`）。
  - 在 `kunTx` 里调用 `plan*Removal` / `execute*Removal`、`transition*`、`edit*`。
  - 把命令返回的 `skipped` 映射成自己的文案。
- 命令在行锁下复检守卫，锁序固定为「内容行 → 审核任务」，并按实际发生的前后状态登记提交后的缓存失效与通知（`server/content/changes.ts`）。入口不再手写这些失效。

## DTO 与写接口的响应

- 资源 tab 的列表、资源详情、后台资源的两个列表、资源的发布与编辑，以及评论分页、评论的发布与编辑，DTO 只由同目录 `_dto.ts` 的映射产出，取数用同一文件里的 include / select：
  - 资源（`app/api/game/resource/_dto.ts`）：`toGameResource` 只给共享缓存里的公开列表；带着访客点赞关系的查询用 `toViewerResource`；后台用 `toAdminResource`；共有字段在 `toResourceCore`。
  - 评论（`app/api/game/comment/_dto.ts`）：`toGameComment`；写入之后读回的行经 `toWrittenComment`。
- 写接口返回经同一映射生成的完整 DTO，或者只返回 id。不另抄映射，不给拿不到的字段填占位值：前端把响应整条换进列表，点赞写死成 0 会清零点赞展示，漏了 `status` 会让被审核拦下的评论仍按公开展示。
- 写入之后在同一事务里读回，投影用 `resourceViewerInclude(uid)` / `commentWriteSelect(uid)`。资源编辑被拦截时，`status` 取转待审核那次写入的值。
- 真库用例 `app/api/game/__tests__/writeResponse.db.test.ts` 守着：写接口的响应与随后那次 GET 逐字段相等。
- 还各自映射的：`/resource` 与首页的资源卡片（`app/api/resource/service.ts`、`app/api/home/service.ts`）、后台评论列表、个人主页的评论。改动到它们时照这个写法迁。

## 评论树

- 树只有两层：`parentId` 是所在根评论的 id，根的全部后代摊平在它的 `reply` 里；直接父评论是 `replyToId`。
- 回复的回复由 `findCommentRoot` 上溯求根，与深链定位共用一条递归 CTE。写路径不传 `visibleTo`、只按结构上溯：链上隔着别人待审核的评论时，按可见性走会找不到根。写路径在持有父评论（发布）或这一行（编辑）的锁之后调用。
- 前端改评论树只经 `components/game/comment/` 下的四个纯函数，资源列表按 id 整条替换，不在组件里逐字段拼服务端字段：
  - `upsertComment`：写入新发布的，没有就插入。
  - `replaceComment`：写入编辑过的，只替换不插入。保存在途时可以关掉弹窗翻页，那条评论可能已不在这一页。
  - `removeComment`：删除。
  - `updateCommentLike`：点赞。

## 收藏与点赞的期望状态契约

- 收藏（`PUT /api/game/favorite`）与评价 / 评论 / 资源三种点赞，请求体必带 `isAdd` / `isLike`，服务端照它执行，不按读到的当前状态翻转。重试、陈旧按钮、另一个标签页发来的同一意图因此是空操作。
- 不要改回 toggle，也不要把字段改成可选：缺省走 toggle 恰好让最容易出错的旧页面继续翻转。缺字段回「页面已更新, 请刷新后重试」，不鉴权、不写库。schema 在 `validations/game.ts`，写 `z.boolean`（见 `api-routes.md`）。
- 事务内的副作用（通知的增删、萌萌点）一律以关系行 `createAndCount` / `deleteAndCount` 返回的行数为门，已处于目标状态时一样也不做。提交后的失效不门控。
- 响应：收藏回 `{ added, isFavorite }`（`isFavorite` 是跨收藏夹的聚合），点赞回布尔终态。按钮按 `prev ± 1` 更新计数，陈旧按钮点一次就与服务端对齐，所以不加 `changed` 字段。
- 点赞流程只有 `app/api/game/_like.ts` 的 `setLike` 一份，三条路由各写一个 `defineLikeTarget` 描述符。新增第四种可点赞的内容只写一个描述符。
- 描述符的 `invalidate` 必填，在事务回调里登记这个目标自己的缓存失效：资源经 `recordKunChanges`，评论分页经 `ctx.afterCommit`，没有共享缓存的（评价）写空实现。
- 并发的请求不取通告锁，靠关系表的复合唯一约束排队。它为什么成立、每种先后的末态，写在真库契约 `app/api/game/__tests__/like.db.test.ts` 与 `app/api/game/favorite/__tests__/route.db.test.ts` 里。
- 收藏那一支的行数门，并发用例看不住（通知另有 `createDedupMessage` 去重兜着），守着它的是「通知被清掉之后再收藏」一例与单测。
- 收藏进私密收藏夹不发通知，见 `viewer-and-permissions.md`；通知里的链接与取消点赞时的清理见 `game-links.md`。

## DTO 的日期（`KunIsoDate`）

- 服务端 DTO 与元数据层的日期字段一律用 `types/date.ts` 的 `KunIsoDate`（带毫秒的 UTC ISO 8601 字符串），唯一出口是 `utils/isoDate.ts` 的 `toKunIsoDate(date)` / `toKunIsoDateOrNull(date)`，只收 `Date`。`as KunIsoDate` 只许在那个文件与测试里写（`kun/inv-date-01`）。
- DTO 不写 `Date | string` 或 `String(date)`。`types/api/__tests__/contract.test.ts` 的 `HasDate` 守卫全部 Route Handler 的出参不含裸 `Date`。
- `utils/pageMetadata.ts` 的 `publishedTime` / `modifiedTime` 只收 `KunIsoDate`，页面与组件不自行 `new Date(x).toISOString()`。
- 不套这个品牌的：外部上游字段（`KunMoyuPatchResource`）、自由文本的发售日期（`released`）、Redis 里的毫秒时间戳（会话、审核健康态、未读的 `asOf`）。
