-- phase: post
-- 萌萌点流水的期初结转 (0030 建的 point_ledger)。余额 user.moemoepoint 与这个用户已有流水之和
-- 不相等的, 补一行 reason = 'carry_over'、delta 为差额的流水; 相等的 (含余额为 0 又没有流水的)
-- 不写。执行之后对每个用户 moemoepoint = SUM(delta) 成立, 由唯一写者 server/points/account.ts
-- 维持 (它不写 carry_over, 这一种只出自本文件)。created 显式写 now() AT TIME ZONE 'UTC': 应用经
-- Prisma 写的是 UTC 墙钟, 列默认值 CURRENT_TIMESTAMP 是会话时区的墙钟 (见 prisma/schema/point.prisma)。
-- 同一次执行写的行 created 相同 (事务开始的时刻), 按 user id 升序插入。
--
-- 为什么是 post: 0030 在构建之前执行, 从那时到切换完成, 旧代码照常改余额、不写流水, 差额还在变;
-- 切换之后写余额的只剩新代码, 它把余额与流水在同一个事务里一起提交, 差额从此不变, 这时补才准。
-- 提前执行的话, 窗口期里旧代码的变动漏在差额之外。
-- 与在线的新代码并发: 一条语句一个快照。新代码的每次写入把余额与流水一起提交, 快照里两样要么都
-- 看得见、要么都看不见, 「余额 − 流水之和」不受并发写入影响; 快照之后提交的写入给两边加同一个
-- delta, 本文件提交之后差额仍为 0。
-- 可以重复执行: 差额为 0 的不写, 紧接着再跑一次插入 0 行。回滚期间旧代码又改了余额的, 重跑只补
-- 那一段漂移 (再写一行 carry_over)。
-- 锁: 读 user 与 point_ledger 只取 ACCESS SHARE, 只挡 DDL。外键检查在语句末尾对每个写入的用户的
-- user 行取 FOR KEY SHARE, 持有到提交: 其间对这些行要 FOR UPDATE 级别锁的写者要等它 —— 改名与
-- 后台改名 (name 是唯一键)、换邮箱与后台改邮箱 (email 同上)、删号的收尾、提交创作者申请、头像 /
-- 签名的审核裁决 (LOCK_PROTOCOL 规则 U)。签到、点赞、扣费、登录只改非键列 (取 NO KEY UPDATE),
-- 与它相容、不受影响 (server/points/__tests__/carryOver.db.test.ts 在真库上钉住两边)。本文件
-- 自己等锁按 tx 文件默认的 lock_timeout (5s), 超时或遇到死锁时执行器整个文件重试 (共 3 次)。
-- 不设 statement_timeout: 扫描阶段不挡业务写入, 跑得慢也无害; 超时只会让 post 步骤失败, 重跑的
-- 还是同一条语句。
-- 实测 (2026-12-12, 合成数据, 本机容器 PostgreSQL 17.11): 照生产的规模造 623,812 个用户, 其中
-- 114,862 个余额非 0 (1 个为负, 最小 -18, 最大 319,058)。没有流水时插入 114,862 行: 第一次
-- (EXPLAIN ANALYZE, 表还不在共享缓冲区里) 3.7 秒, 其中外键检查 2.0 秒; 之后直接执行 1.4–3.0 秒。
-- 先有 5,000 行流水 (3,000 个用户) 时插入 117,313 行, 约 1.1 秒, 其中外键检查 0.7 秒。上面那些
-- 写者最多等到本文件提交, 约为外键检查那一段。
-- 失败: 执行期间有账号被删掉 (快照里还在、外键检查时已不在) 报 23503, 整个文件回滚, post 步骤
-- 失败、部署以退出码 2 结束 (新构建照常在线); 重跑 pnpm db:migrate --phase post 即可。
-- 回滚影响: 无数据影响, 只往流水表里插行。回滚到不写流水的代码之后, 其间的余额变动没有流水;
-- 再升级时台账里已有本文件, 不会再执行: 要在再升级的切换完成之后手工重跑本文件的语句, 把回滚
-- 期间的漂移补成新的一行期初结转 (同 0026)。
-- 核对 (应返回 0 行; 一条语句一个快照, 线上照常写入时也是 0 行):
--   SELECT u."id", u."moemoepoint", COALESCE(l."total", 0) AS "total"
--   FROM "user" AS u
--   LEFT JOIN (
--       SELECT "user_id", SUM("delta") AS "total" FROM "point_ledger" GROUP BY "user_id"
--   ) AS l ON l."user_id" = u."id"
--   WHERE u."moemoepoint" <> COALESCE(l."total", 0);

INSERT INTO "point_ledger" ("user_id", "delta", "reason", "created")
SELECT
    u."id",
    (u."moemoepoint" - COALESCE(l."total", 0))::integer,
    'carry_over',
    now() AT TIME ZONE 'UTC'
FROM "user" AS u
LEFT JOIN (
    SELECT "user_id", SUM("delta") AS "total"
    FROM "point_ledger"
    GROUP BY "user_id"
) AS l ON l."user_id" = u."id"
WHERE u."moemoepoint" <> COALESCE(l."total", 0)
ORDER BY u."id";
