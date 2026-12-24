-- phase: pre
-- lock_timeout: 1s
-- moderation_task 加 game_id 列, 与旧列 patch_id 双向同步。游戏条目在库里从 patch 改名为 game
-- (0036) 的第一步: 这张表的名字不变, 旧代码要的 patch_id 与新代码要的 game_id 只能同时在同一张
-- 表上。它有十几万行, 回填单独放在这里, 不与 0036 的全站持锁混在一个事务里。
--
-- 触发器函数 legacy_patch_id_sync 在 0036 里也给 user_feedback 用: 插入时哪一列有值就补另一列, 更新时哪一列
-- 变了就跟哪一列。外键的 ON DELETE SET NULL 同样是一次 UPDATE, 也会触发。先回填后建触发器: 加列的锁
-- 持有到提交, 其间没有并发写入, 回填就不必逐行经过触发器。
--
-- 为什么是 pre: 新代码读写 game_id。旧代码 (部署窗口里在线的, 以及回滚回去的) 只认识 patch_id。
-- 锁: 加可空列与建触发器只改元数据, 但对 moderation_task 取的 ACCESS EXCLUSIVE 持有到回填提交:
-- 生产副本 11.6 万行, 整个文件实测约 1.5 秒, 期间提交待审内容与审核 worker 排队。
-- 回滚影响: 无。旧代码照常读写 patch_id, 触发器保证 game_id 同步, 再升级时不缺数据。
-- 旧列与触发器由之后的收尾迁移删除, 前提见 0036。

ALTER TABLE "moderation_task" ADD COLUMN     "game_id" INTEGER;

UPDATE "moderation_task" SET "game_id" = "patch_id" WHERE "patch_id" IS NOT NULL;

CREATE FUNCTION legacy_patch_id_sync() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.game_id := COALESCE(NEW.game_id, NEW.patch_id);
    NEW.patch_id := NEW.game_id;
  ELSIF NEW.game_id IS DISTINCT FROM OLD.game_id THEN
    NEW.patch_id := NEW.game_id;
  ELSIF NEW.patch_id IS DISTINCT FROM OLD.patch_id THEN
    NEW.game_id := NEW.patch_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER legacy_patch_id_sync
BEFORE INSERT OR UPDATE OF game_id, patch_id
ON "moderation_task"
FOR EACH ROW EXECUTE FUNCTION legacy_patch_id_sync();
