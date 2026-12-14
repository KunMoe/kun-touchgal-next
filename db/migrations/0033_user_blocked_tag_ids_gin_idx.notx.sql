-- phase: post
-- user.blocked_tag_ids 的部分 GIN 索引: 只索引至少屏蔽了一个标签的用户 (绝大多数用户为空数组,
-- 不进索引, 也不影响签到 / 萌萌点等非 blocked_tag_ids 列的 HOT 更新)。
-- 供 0034 的 patch_tag AFTER DELETE 触发器与 app/api/tag/delete.ts 的受影响用户查询使用,
-- 避免删除标签时全表扫描数十万行 user。查询必须显式带上 cardinality("blocked_tag_ids") > 0,
-- 规划器才能命中本部分索引。
--
-- 为什么是 post: 新旧代码都不依赖它, 建在 0034 触发器之前 (同为 post 阶段按编号顺序执行)。
-- Prisma 7 的 migrate diff 忽略部分索引, 定义由 db/objects.snapshot.sql 守护。
-- 锁: CONCURRENTLY 对 user 表只取 SHARE UPDATE EXCLUSIVE, 不挡读写, 但要等建索引开始时
-- 在途的事务结束。被打断留下的 INVALID 索引由执行器在重跑时先删后建。
-- 回滚影响: 无。

CREATE INDEX CONCURRENTLY IF NOT EXISTS user_blocked_tag_ids_gin_idx
  ON "user" USING gin ("blocked_tag_ids")
  WHERE cardinality("blocked_tag_ids") > 0;
