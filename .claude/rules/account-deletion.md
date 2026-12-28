---
paths:
  - 'server/account/**'
  - 'prisma/schema/user.prisma'
  - 'prisma/__tests__/user-fk-actions.test.ts'
  - 'server/game/delete.ts'
  - 'server/admin/{comment,rating,resource}/delete.ts'
  - 'app/api/admin/user/**'
  - 'components/admin/user/**'
---

# 账号删除与指向 user 的外键

封禁与删会话走的安全事件见 `auth-security-events.md`；锁的先后见 `transactions-and-locks.md`。

## 流程

- 删号只走 `server/account/deleteAccount.ts` 的 `deleteAccount`，全仓只有它删 user 行。三步，中途失败或超出预算都可以重跑续上：
  1. 封禁先行：`status=2` 并删光会话。
  2. 按 `ACCOUNT_PURGE_ORDER` 分批调用现成的删除服务（`deleteGameById`、后台的 `deleteResource` / `deleteComment` / `deleteRating`）。
  3. 收尾：在 user 行 `FOR UPDATE` 下复核每类 purge 都为 0，才删 user 行。
- 收尾的完备性靠这把锁，不靠封禁（在途请求照样会提交），理由与锁序在 `deleteAccount.ts` 的文件头。
- 一次请求超出时间预算返回 `done: false`（已封禁、删了一部分），再请求一次续上。
- 不要为删号另抄那些服务的清理序列：对服务的修复会自动覆盖删号。

## 新增指向 user 的外键

先在 `server/account/userReferences.ts` 归类，`prisma/__tests__/user-fk-actions.test.ts` 双向执法：

- `cascade`：子行的效果只留在库内。被共享缓存内嵌的，在 `deleteAccount.ts` 的 `CASCADE_PROJECTIONS` 登记收尾时的失效。
- `set-null`：表达「谁建的 / 谁操作的」。列可空，读点显示 `DELETED_USER_NAME`。
- `purge`：有库外效果（S3、搜索、审核队列、站内信死链、派生计数）。在 `server/account/purgers.ts` 写清除器，并在 `server/account/purgeCounts.ts` 写计数，漏写哪一个 typecheck 都报错。

## 计数与预览

- 各类还剩多少行只有 `purgeCounts.ts` 的 `countRemaining` 一份：清除途中报告的「还剩」、收尾在 user 行锁下的复核、删号弹窗经只读的 `GET /api/admin/user/deletion`（`previewAccountDeletion`）给管理员看的计数，都是它。
- `purgeCounts.ts` 不导入任何删除服务，也不要把预览挪回 `deleteAccount.ts` 或 `purgers.ts`：管理审计按路由文件的导入闭包对账，只读入口的闭包里不该有写入，挪了 `app/api/__tests__/routeManifest.test.ts` 会红。
- `countRemaining` 只数该用户名下的行。会被连带删掉的别人的内容由同一个文件的 `countCollateral` 另数（挂在他建档的游戏下的资源 / 评论 / 评价 / 收藏、他的资源下面的评论、对他评论的整棵回复），只随预览的 `collateral` 回出，不并进 `remaining`：收尾的复核只看 `remaining`。
- 改删除服务的级联范围时，`countCollateral` 的递归 SQL 一起改。「预览的数等于删号实际带走的别人的行数」由 `server/account/__tests__/deleteAccount.db.test.ts` 在真库上钉住。

## 删号弹窗（`components/admin/user/UserDelete.tsx`）

- 统计出来之前「永久删除用户」不可点：点下去就封禁并开始删。
- 统计失败时显示包在 `KunListRegion` 里的 `KunListError`，「重试」之后的焦点由它接住。
- 删除请求失败之后回到统计、重新数一次，续删界面也一样：失败可能发生在又删掉一部分之后，上一次报告的「还剩」不再可信。
