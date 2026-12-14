-- phase: post
-- lock_timeout: 5s
-- 删除 patch_tag 时自动清理 user.blocked_tag_ids 中的对应 id (X14-02), 同事务修剪存量死 id。
--
-- 背景: user.blocked_tag_ids 是不带外键的反范式 int[] 数组。此前删除标签不清理数组里的该 id,
-- 死 id 在设置页不可见 (GET 回查 patch_tag 后过滤) 也无法经界面移除, 却继续占 400 上限, 且在
-- 只剩死 id 时让该用户每次请求都跳过列表共享缓存。
--
-- 为什么放在 DB 层触发器: 覆盖所有删除 patch_tag 的路径 (DELETE /api/tag、后续标签合并、运维 SQL),
-- 不靠各调用点自觉。语句级 AFTER DELETE + transition table (old_rows): 一次批量删多个标签只查一次
-- user 表, 0 行删除时直接返回不扫表; FOR 循环按 user.id 升序逐行点查更新 (与 0004 同形), 保证
-- 并发删不同标签时对 user 行的加锁顺序全局一致、不会互等; UPDATE 只改非键列 blocked_tag_ids
-- (取 FOR NO KEY UPDATE, 与外键检查的 FOR KEY SHARE 相容), 并在每行 UPDATE 内按最新行版本重算
-- 数组 (保序, 不丢并发写入的其它屏蔽标签)。不触碰 user.updated (与 0002 / 0004 / resetDailyTask 一致)。
--
-- 为什么是 post: 新代码不依赖触发器先于切换上线 (旧代码删除标签的行为与现状一致, 切换后执行
-- post 时装触发器并同事务清完存量死 id), 也避免排在待执行的 post 迁移之后触发
-- pending-post-before-pre。
-- 锁: CREATE OR REPLACE TRIGGER 对 patch_tag 取 SHARE ROW EXCLUSIVE 直到提交, 期间无法增删
-- patch_tag, 紧随其后的存量修剪因此看到稳定的 patch_tag 集合; 存量修剪只锁实际含死 id 的 user 行
-- (按 id 升序, FOR NO KEY UPDATE), 同样在每行 UPDATE 内直接引用当前行的 blocked_tag_ids, 与并发
-- addBlockedTag / deleteBlockedTag 相容、不覆盖并发新增的存活标签。
-- 回滚影响: 无。旧构建对已修剪的数组与该触发器完全兼容; 重复执行存量修剪无变化。

CREATE OR REPLACE FUNCTION patch_tag_blocked_ids_trg_del() RETURNS trigger AS $$
DECLARE
  deleted_ids integer[];
  r RECORD;
BEGIN
  SELECT array_agg(id) INTO deleted_ids FROM old_rows;
  IF deleted_ids IS NULL THEN
    RETURN NULL;
  END IF;

  FOR r IN
    SELECT id
    FROM "user"
    WHERE cardinality("blocked_tag_ids") > 0
      AND "blocked_tag_ids" && deleted_ids
    ORDER BY id
  LOOP
    UPDATE "user"
    SET "blocked_tag_ids" = ARRAY(
      SELECT t.tag_id
      FROM unnest("blocked_tag_ids") WITH ORDINALITY AS t(tag_id, ord)
      WHERE NOT (t.tag_id = ANY(deleted_ids))
      ORDER BY t.ord
    )
    WHERE id = r.id
      AND "blocked_tag_ids" && deleted_ids;
  END LOOP;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER patch_tag_blocked_ids_trg_del
AFTER DELETE ON "patch_tag"
REFERENCING OLD TABLE AS old_rows
FOR EACH STATEMENT EXECUTE FUNCTION patch_tag_blocked_ids_trg_del();

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT id
    FROM "user"
    WHERE cardinality("blocked_tag_ids") > 0
      AND EXISTS (
        SELECT 1
        FROM unnest("blocked_tag_ids") AS tag_id
        WHERE NOT EXISTS (SELECT 1 FROM "patch_tag" pt WHERE pt.id = tag_id)
      )
    ORDER BY id
  LOOP
    UPDATE "user"
    SET "blocked_tag_ids" = ARRAY(
      SELECT t.tag_id
      FROM unnest("blocked_tag_ids") WITH ORDINALITY AS t(tag_id, ord)
      WHERE EXISTS (SELECT 1 FROM "patch_tag" pt WHERE pt.id = t.tag_id)
      ORDER BY t.ord
    )
    WHERE id = r.id
      AND cardinality("blocked_tag_ids") > 0
      AND EXISTS (
        SELECT 1
        FROM unnest("blocked_tag_ids") AS tag_id
        WHERE NOT EXISTS (SELECT 1 FROM "patch_tag" pt WHERE pt.id = tag_id)
      );
  END LOOP;
END
$$;
