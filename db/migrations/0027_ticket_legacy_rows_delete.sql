-- phase: post
-- 删掉 user_message 里已经搬进 creator_application / user_feedback 的旧工单行 (T43, 所有者
-- 2026-12-08 裁定删除)。排在 0026 之后: 0026 补完切换窗口、旧代码已经停写之后才删。
--
-- 删哪些: 工单行 (type 为 apply / feedback、sender_id 非空、recipient_id 为空) 并且
--   (1) 新表里有 legacy_message_id 指向它 (已经搬过去), 或
--   (2) 是待处理的旧申请、而这个人在新表里有一条待处理的申请 (按「一人只留一条」没搬的重复)。
-- 两条都不满足的不删: 没搬过去的数据不在这里丢。发给用户的结果通知 (sender_id 为空) 是通知,
-- 不动。生产 12-08 只读核对: 工单行 2551 条 (申请 340、反馈 2211), 没有待处理的申请。
-- 丢掉的只有反馈正文里拼接时加的表头 (用户名与游戏名): 用户与游戏分列存在新表里; 搬迁之后
-- 游戏又被删掉的, 游戏名就没有了 (复核 F6, 裁决接受显示「游戏已删除」)。
--
-- 为什么是 post: 要等 0026 补完窗口、旧代码停写之后; 新代码不读这些行。
-- 锁: DELETE 对 user_message 取 ROW EXCLUSIVE (与读写都相容), 只对要删的这两千多行取行锁; 切换
-- 之后没有代码碰它们。user_message 上没有触发器, 也没有外键指向它。
-- 回滚影响: 删除不可逆, 要找回只能从备份恢复。执行之后回滚到 T43 之前的构建, 旧后台的申请与
-- 反馈列表里只剩回滚期间新写的工单, 之前的都在新表里、旧代码看不到。再升级时按 0024 的说明在
-- 切换之后重跑 0026, 想把回滚期间的旧行也清掉就再手工跑一次本文件的语句 (可重复执行)。

DELETE FROM "user_message" AS m
WHERE m."type" IN ('apply', 'feedback')
  AND m."sender_id" IS NOT NULL
  AND m."recipient_id" IS NULL
  AND (
    EXISTS (SELECT 1 FROM "creator_application" AS a WHERE a."legacy_message_id" = m."id")
    OR EXISTS (SELECT 1 FROM "user_feedback" AS f WHERE f."legacy_message_id" = m."id")
    OR (
      m."type" = 'apply'
      AND m."status" IN (0, 1)
      AND EXISTS (
        SELECT 1 FROM "creator_application" AS a
        WHERE a."user_id" = m."sender_id" AND a."status" = 'pending'
      )
    )
  );
