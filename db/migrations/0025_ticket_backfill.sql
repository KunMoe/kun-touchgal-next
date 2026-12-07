-- phase: pre
-- 把 user_message 里的旧工单搬进 0024 建的两张表 (T43)。新代码上线之后只读写新表, 所以存量要在
-- 切换之前就位; 本文件执行完到切换之间旧代码新写的、新处理的, 由 0026 (post) 补上。
--
-- 搬哪些行: type 为 'apply' / 'feedback' 且 sender_id 非空、recipient_id 为空的行 (用户提交的工单)。
-- 同为这两种 type、发给用户的处理结果通知 (sender_id 为空) 是通知, 留在 user_message。
-- 映射:
--   申请: status 0 / 1 → pending (1「已读」申请到不了, 照旧算待处理), 2 → approved, 3 → declined;
--         已处理的 handled_at 取来源行的 updated (状态改写是这一行唯一的更新)。拒绝原因与处理人
--         当时没有落在这一行上, reason 留空串、handler_id 留空。待处理的一个人只搬一条: 新表里已经
--         有他待处理的申请就不搬 (0026 执行时, 那是切换之后经新代码提交的), 来源里同一个人有多条
--         待处理的 (旧代码先查后插, 并发时会重) 只搬最早的那条 (本机 09-17 副本里没有这种人)。
--   反馈: status 0 → open, 其余 → handled, handled_at 同上; patch_id 按 link ('/' || unique_id)
--         反查。正文去掉拼接时加的表头: 2026-03-31 之前是「用户: <名> 对 游戏: <游戏名> 提交了一个
--         反馈\n\n反馈内容\n\n」, 之后是「<名> 对「<游戏名>」提交了反馈\n\n」(app/api/patch/feedback
--         原来的拼法)。表头只认第一行, 按整行匹配, 正文里出现同样的字也不会切错 (旧的处理路由按
--         最后一个空行切, 正文带空行就丢段, P06-04)。反查不到游戏的 (link 为空, 或游戏已删除) 保留
--         整段原文: 游戏名只在那段文本里。截到 5000 个字符以内 (列宽)。
-- 已经搬过的行在 SELECT 里就排除 (不然 ON CONFLICT 之前已经取了序列号, 重复执行会让 id 跳号),
-- legacy_message_id 的唯一索引兜底; 本文件与 0026 都可以重复执行。按来源 id 的顺序插入, 新表的 id
-- 与原来的先后一致。
--
-- 为什么是 pre: 新代码一上线就只看新表, 存量不先搬过来, 切换之后后台的列表是空的、待审的申请
-- 不被资格判定看到。
-- 锁: 读 user_message 与 patch 只取 ACCESS SHARE。往新表插行时外键检查对申请人 / 反馈人的 user 行
-- 与反馈的 patch 行取 FOR KEY SHARE, 持有到提交 (本机 09-17 的生产副本上 2,433 行、约 2 秒): 其间
-- 删这些用户、删或改这些游戏唯一键的事务要等它。拿不到锁时按 tx 文件的默认 lock_timeout 失败,
-- 部署在切换之前中止, 重跑即可。
-- 回滚影响: 无数据影响, 只往新表里插行。回滚之后的事见 0024 的说明。

INSERT INTO "creator_application" ("status", "user_id", "handled_at", "legacy_message_id", "created", "updated")
SELECT
    CASE m."status" WHEN 2 THEN 'approved' WHEN 3 THEN 'declined' ELSE 'pending' END,
    m."sender_id",
    CASE WHEN m."status" IN (2, 3) THEN m."updated" END,
    m."id",
    m."created",
    m."updated"
FROM "user_message" AS m
WHERE m."type" = 'apply'
  AND m."sender_id" IS NOT NULL
  AND m."recipient_id" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "creator_application" AS c WHERE c."legacy_message_id" = m."id")
  AND (
    m."status" IN (2, 3)
    -- 待处理的只搬一条: 这个人在新表里已经有待处理的申请 (切换之后经新代码提交的) 就不搬;
    -- 来源里同一个人有多条待处理的 (旧代码先查后插, 并发时会重), 只搬最早的那条
    OR (
      NOT EXISTS (
        SELECT 1 FROM "creator_application" AS c
        WHERE c."user_id" = m."sender_id" AND c."status" = 'pending'
      )
      AND NOT EXISTS (
        SELECT 1 FROM "user_message" AS o
        WHERE o."type" = 'apply'
          AND o."sender_id" = m."sender_id"
          AND o."recipient_id" IS NULL
          AND o."status" IN (0, 1)
          AND o."id" < m."id"
      )
    )
  )
ORDER BY m."id"
ON CONFLICT ("legacy_message_id") DO NOTHING;

INSERT INTO "user_feedback" ("content", "status", "user_id", "patch_id", "handled_at", "legacy_message_id", "created", "updated")
SELECT
    left(
        CASE
            WHEN p."id" IS NULL THEN m."content"
            WHEN m."content" ~ E'^[^\n]* 对「[^\n]*」提交了反馈\n\n'
                THEN regexp_replace(m."content", E'^[^\n]* 对「[^\n]*」提交了反馈\n\n', '')
            ELSE regexp_replace(m."content", E'^用户: [^\n]* 对 游戏: [^\n]* 提交了一个反馈\n\n反馈内容\n\n', '')
        END,
        5000
    ),
    CASE WHEN m."status" = 0 THEN 'open' ELSE 'handled' END,
    m."sender_id",
    p."id",
    CASE WHEN m."status" <> 0 THEN m."updated" END,
    m."id",
    m."created",
    m."updated"
FROM "user_message" AS m
LEFT JOIN "patch" AS p ON m."link" = '/' || p."unique_id"
WHERE m."type" = 'feedback'
  AND m."sender_id" IS NOT NULL
  AND m."recipient_id" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "user_feedback" AS f WHERE f."legacy_message_id" = m."id")
ORDER BY m."id"
ON CONFLICT ("legacy_message_id") DO NOTHING;
