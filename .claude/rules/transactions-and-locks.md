# 事务与锁（硬规则）

这份不带 `paths`，每个会话都加载：它管的代码分散在 `server/` 与 `app/api/` 各处，只靠路径触发容易漏。理由与细节在 `server/db/tx.ts`、`server/db/locks.ts` 的文件头。

## 事务

- 事务一律经 `server/db/tx.ts` 的 `kunTx(name, body, options)` 开启，不直接调 `prisma.transaction`（`kun/inv-tx-01`；迁移脚本、`scripts/` 与测试除外）。
- 多表变更与管理审计放在同一个事务里。失效 Redis、刷新用户会话、触发搜索同步在提交之后做。
- 回调不返回字符串（`prisma.transaction` 的回调 `return` 字符串等于提交）。业务失败用 `ctx.fail(消息)`；失败但已做的写入必须落库时 `return ctx.commitWith(消息)`。没有值可返回的回调就不 `return`，由入口写 `return failure ?? {}`。
- 可丢失的提交后副作用用 `ctx.afterCommit(key, effect)`。必须成功的写入与管理审计留在事务里，不放进 `afterCommit`（`kun/inv-audit-01`）。
- 「没有提交就要清理」的库外产物用 `onRollback`，不挂 `.catch`（正常结束与 `ctx.fail` 都到不了那里）：事务开始之前就已存在的（已绑定的 S3 对象、先传好的封面）用选项 `onRollback`，回调里才产生的在产生之前调 `ctx.onRollback(key, effect)`。commit 抛错按没有提交处理，清理自己要能分辨行是否其实已落库。上传一律排在事务之前，不要挪回事务里。
- 唯一约束、外键、目标行不存在的文案用选项 `violations: { unique | foreignKey | rowMissing: 文案 }`，不手写 `.catch`；没列出的违例原样抛出。
- 按唯一键改 / 删一行、而它必须还在的，套 `server/db/rows.ts` 的 `kunExisting(await …)`：`updateFirst` / `deleteFirst` 命中 0 行返回 `null`，不抛错。
- 回调的输出只走返回值与 `ctx`，不写外层变量、不往外层数组里 push：`retry` 重放的是整段回调。`server/db/__tests__/txClosure.test.ts` 只看得到直接写在回调里的，回调调用的 helper 要带出结果同样走返回值。
- `retry` 默认 0，只对事务冲突（40001 / 40P01）重放。回调里做了库外 I/O 的事务不要开。

## 锁

- 新写带锁的事务、或改现有的取锁顺序之前，先读 `server/db/locks.ts` 文件头的 `LOCK_PROTOCOL`：加锁方向、规则（C / P / S / K / U / A / G / M）与已知逆序只写在那里。改了顺序或发现新的逆序，改的也是它。站点注释只写本事务自己取了什么锁，提到别的路径时引用规则号，不复述对方的顺序。
- 修已知逆序要先有真库的两事务复现（`server/db/__tests__/lockOrder.db.test.ts`），新顺序不更差才合入。
- game 聚合（`type` / `language` / `platform`、`resource_update_time` 与计数列）只有 game 行锁一把互斥量，不要加第二把。显式取它默认用 `lockGameRows`（`FOR NO KEY UPDATE`、按 id 升序），`recalcGameType` 的第一条语句就是它（先读后锁会丢更新）。
- 换封面、重写、删游戏、评价删除、收藏、回复与 `pinGameRowsOfComments` 用的是别的写法，理由登记在规则 M，不要统一成 `lockGameRows`。
- 行锁写 `.forUpdate()` / `.forNoKeyUpdate()` / `.forKeyShare()`，不为加锁写原生 SQL。
- 一批内容可能跨多个游戏时，锁完内容行之后、第一条写语句之前调 `lockGameRows`。删评论要把整棵回复子树锁住。
- 评论的变更（迁移、编辑、删除，以及自己先锁评论行的审核裁决与申诉处理）在锁评论行之前先调 `pinGameRowsOfComments`；新增一个先锁评论行的入口时由入口自己先钉。不要反过来让删游戏预锁评论行。资源删除锁它下面的评论行时不钉。
- 通告锁只经 `lockAdvisory(tx, 域名, 键)`（`kun/inv-lock-01`），域号只在 `ADVISORY_DOMAIN` 登记，退役的号不复用。点赞与收藏不取通告锁，不要加回。
- `server/db/locks.ts` 只许类型导入（`kun/inv-lock-02`：迁移执行器从它取域号）。它的锁函数只收事务客户端，拿到顶层 `prisma` 直接抛错。

这几处的先后是修过互等之后定下的，不要挪回去：

- 下载计数：资源行 → 链接行 → game 行。
- 发布资源：奖励（作者的 user 行）排在写 game 行之后。作者的 user 行一律排在内容行与 game 行之后，不预先锁。
- 资源删除：拿 game 行之前先升序锁住资源下的评论行；资源评论的审核任务与申诉，在资源删除之后按删除前收集的评论 id 清。
- 删游戏：锁完资源行 → 对 game 行取 `FOR UPDATE` → 才收集级联会带走的资源、评论与评价。
- 收藏 / 取消收藏：碰收藏关系行之前先对 game 行取 `FOR KEY SHARE`。
- 评论的点赞 / 取消点赞：动点赞行与这条赞的站内信之前，先对评论行取 `FOR KEY SHARE`。
- 删游戏与删收藏夹的事务带 `retry: 2`，靠重放兜住钉不住的互等。往回调里加 S3、搜索一类库外的直接调用之前，先把重试去掉。
