-- phase: pre
-- 删掉 game (content_limit) 的单列索引: (content_limit, id) 的前导列就是它, 按 content_limit
-- 过滤与计数都能改走那一个, 单列的这份只是多占空间、多一份写入维护。
--
-- 为什么是 pre: 新旧构建都不依赖它, 先删不影响任何一个; 写成 post 会挡住之后的 pre 迁移。
-- 锁: CONCURRENTLY 不挡读写, 但要等在途的事务结束。等待中被打断会留下 INVALID 索引,
-- 重跑 pnpm db:migrate 时由同一条语句删掉。
-- 回滚影响: 无。

DROP INDEX CONCURRENTLY IF EXISTS "game_content_limit_idx";
