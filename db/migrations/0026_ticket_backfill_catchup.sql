-- phase: post
-- 工单搬迁的收尾 (T43)。0025 在构建之前执行, 从那时到切换完成, 旧代码仍在读写 user_message 里的
-- 工单: 这期间新提交的申请与反馈新表里没有, 被处理掉的那几条在新表里仍是待处理。本文件在切换之后
-- 执行, 此后再没有代码写旧工单行:
--   1. 与 0025 相同的两条 INSERT (ON CONFLICT DO NOTHING), 补上窗口期里新写的行;
--   2. 来源行已被旧代码处理、新表里仍是待处理的, 照来源行改成已处理。只改仍是 pending / open
--      的: 新代码只写新表, 不会动来源行, 新表里已经处理过的以新表为准。
-- 窗口从 0025 执行一直到切换 (整个构建), 切换到本文件执行之间 (健康闸门的观察期, 约半分钟)
-- 窗口期的工单在后台看不到, 执行之后出现。窗口期里经旧代码提交了申请、切换之后又经新代码提交了
-- 一次的人, 旧的那条不搬 (一个人只留一条待处理, 规则见 0025)。窗口期里旧代码处理过、又在本文件
-- 执行之前被新代码再处理一次的, 用户会多收到一条结果通知。
--
-- 为什么是 post: 要等旧代码停止写旧工单行之后才能补全。
-- 锁: 只碰窗口期里的几行, 外键检查与 0025 相同。
-- 回滚影响: 无, 只改新表。回滚之后再升级时, 台账里已有本文件, 要在再升级的切换完成之后手工重跑
-- 本文件的语句, 把回滚期间旧代码写的、处理的工单补过来 (见 0024 的说明)。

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

UPDATE "creator_application" AS a
SET "status" = CASE m."status" WHEN 2 THEN 'approved' ELSE 'declined' END,
    "handled_at" = m."updated",
    "updated" = m."updated"
FROM "user_message" AS m
WHERE a."legacy_message_id" = m."id"
  AND a."status" = 'pending'
  AND m."status" IN (2, 3);

UPDATE "user_feedback" AS f
SET "status" = 'handled',
    "handled_at" = m."updated",
    "updated" = m."updated"
FROM "user_message" AS m
WHERE f."legacy_message_id" = m."id"
  AND f."status" = 'open'
  AND m."status" <> 0;
