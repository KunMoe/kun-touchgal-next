-- phase: pre
-- lock_timeout: 1s
-- 游戏条目在库里从 patch 改名为 game: 17 张表、它们的序列、patch_id / patch_rating_id 列、约束、
-- 索引、触发器与触发器函数。代码里的名字早一个版本已经改过 (那一版用 @@map / @map 指着旧名)。
--
-- 旧名继续可用, 供两种旧代码: 迁移执行之后到切换之前仍在线的旧构建 (隔着整个构建), 以及回滚回去
-- 的旧构建。17 个旧表名各建一个同名视图, 列名照旧; 它们是可自动更新的简单视图, 插入、更新、
-- 删除、ON CONFLICT、RETURNING 与 FOR UPDATE / FOR SHARE 系列行锁都落到底下的表。
-- search_outbox 与 user_feedback 的表名不变, 用不了同名视图: 原来的列改名为 game_id, 另加一个
-- patch_id 列由触发器同步 (user_feedback 用 0035 的 legacy_patch_id_sync)。旧代码在 search_outbox 上
-- 写 ON CONFLICT (patch_id), 那一列要有唯一索引; 而 ON CONFLICT 只替它点名的那个索引兜并发, 两个
-- 事务同时首次入队同一个游戏时, 另一个唯一索引会直接报 23505 (实测 32 并发打 3 个 id 必现)。所以新代码
-- 插入时 patch_id 先留空、插入之后再由 AFTER 触发器补, 新代码上不会冲突。旧代码在这份库上仍有这个
-- 窗口 (主键是它没点名的那一个), 只在部署的几分钟与回滚期间, 撞上的那次写入报错、重试即可。
--
-- 外键只改名、不重建: 删游戏时各外键级联的先后取自内部触发器的名字 (带 OID), 重建会改变它
-- (server/db/locks.ts 的 R8)。
--
-- 为什么是 pre: 新代码只认识新名字。
-- 锁: 全是元数据改动 (两张小表的回填除外), 但对 19 张表都取 ACCESS EXCLUSIVE 并持有到提交, 期间
-- 全站读写排队; 生产副本上拿到锁之后不到 0.1 秒。先一次把锁拿齐: 等锁时后面的语句都跟着排队, 所以每
-- 张表只等 1s, 拿不到就整个文件回滚、由执行器重试, 都拿不到则部署在切换之前中止, 重跑即可。
-- 放在低峰执行。
-- 回滚影响: 可以回到上一个版本 (经视图读写)。不要回到更早的、还没改代码命名的构建: 那些版本建档
-- 取号用 pg_get_serial_sequence('patch', 'id'), 在视图上得到 NULL, 建档会失败, 其余功能照常。
-- 视图、两列 patch_id、触发器由之后的收尾迁移删除, 前提是盘上保留的发布里已经没有用旧名的。

LOCK TABLE
  "patch",
  "patch_alias",
  "patch_comment",
  "patch_company",
  "patch_company_relation",
  "patch_rating",
  "patch_rating_like",
  "patch_rating_stat",
  "patch_report",
  "patch_resource",
  "patch_resource_link",
  "patch_tag",
  "patch_tag_relation",
  "user_patch_comment_like_relation",
  "user_patch_favorite_folder",
  "user_patch_favorite_folder_relation",
  "user_patch_resource_like_relation",
  "search_outbox",
  "user_feedback"
IN ACCESS EXCLUSIVE MODE;

-- 表
ALTER TABLE "patch" RENAME TO "game";

ALTER TABLE "patch_alias" RENAME TO "game_alias";

ALTER TABLE "patch_comment" RENAME TO "game_comment";

ALTER TABLE "patch_company" RENAME TO "game_company";

ALTER TABLE "patch_company_relation" RENAME TO "game_company_relation";

ALTER TABLE "patch_rating" RENAME TO "game_rating";

ALTER TABLE "patch_rating_like" RENAME TO "game_rating_like";

ALTER TABLE "patch_rating_stat" RENAME TO "game_rating_stat";

ALTER TABLE "patch_report" RENAME TO "game_report";

ALTER TABLE "patch_resource" RENAME TO "game_resource";

ALTER TABLE "patch_resource_link" RENAME TO "game_resource_link";

ALTER TABLE "patch_tag" RENAME TO "game_tag";

ALTER TABLE "patch_tag_relation" RENAME TO "game_tag_relation";

ALTER TABLE "user_patch_comment_like_relation" RENAME TO "user_game_comment_like_relation";

ALTER TABLE "user_patch_favorite_folder" RENAME TO "user_game_favorite_folder";

ALTER TABLE "user_patch_favorite_folder_relation" RENAME TO "user_game_favorite_folder_relation";

ALTER TABLE "user_patch_resource_like_relation" RENAME TO "user_game_resource_like_relation";

-- 序列
ALTER SEQUENCE "patch_alias_id_seq" RENAME TO "game_alias_id_seq";

ALTER SEQUENCE "patch_comment_id_seq" RENAME TO "game_comment_id_seq";

ALTER SEQUENCE "patch_company_id_seq" RENAME TO "game_company_id_seq";

ALTER SEQUENCE "patch_company_relation_id_seq" RENAME TO "game_company_relation_id_seq";

ALTER SEQUENCE "patch_id_seq" RENAME TO "game_id_seq";

ALTER SEQUENCE "patch_rating_id_seq" RENAME TO "game_rating_id_seq";

ALTER SEQUENCE "patch_rating_like_id_seq" RENAME TO "game_rating_like_id_seq";

ALTER SEQUENCE "patch_report_id_seq" RENAME TO "game_report_id_seq";

ALTER SEQUENCE "patch_resource_id_seq" RENAME TO "game_resource_id_seq";

ALTER SEQUENCE "patch_resource_link_id_seq" RENAME TO "game_resource_link_id_seq";

ALTER SEQUENCE "patch_tag_id_seq" RENAME TO "game_tag_id_seq";

ALTER SEQUENCE "patch_tag_relation_id_seq" RENAME TO "game_tag_relation_id_seq";

ALTER SEQUENCE "user_patch_comment_like_relation_id_seq" RENAME TO "user_game_comment_like_relation_id_seq";

ALTER SEQUENCE "user_patch_favorite_folder_id_seq" RENAME TO "user_game_favorite_folder_id_seq";

ALTER SEQUENCE "user_patch_favorite_folder_relation_id_seq" RENAME TO "user_game_favorite_folder_relation_id_seq";

ALTER SEQUENCE "user_patch_resource_like_relation_id_seq" RENAME TO "user_game_resource_like_relation_id_seq";

-- 列
ALTER TABLE "game_alias" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_comment" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_company_relation" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_rating" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_rating_like" RENAME COLUMN "patch_rating_id" TO "game_rating_id";

ALTER TABLE "game_rating_stat" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_report" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_resource" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "game_tag_relation" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "search_outbox" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "user_feedback" RENAME COLUMN "patch_id" TO "game_id";

ALTER TABLE "user_game_favorite_folder_relation" RENAME COLUMN "patch_id" TO "game_id";

-- 主键与外键
ALTER TABLE "game" RENAME CONSTRAINT "patch_pkey" TO "game_pkey";

ALTER TABLE "game" RENAME CONSTRAINT "patch_user_id_fkey" TO "game_user_id_fkey";

ALTER TABLE "game_alias" RENAME CONSTRAINT "patch_alias_pkey" TO "game_alias_pkey";

ALTER TABLE "game_alias" RENAME CONSTRAINT "patch_alias_patch_id_fkey" TO "game_alias_game_id_fkey";

ALTER TABLE "game_comment" RENAME CONSTRAINT "patch_comment_pkey" TO "game_comment_pkey";

ALTER TABLE "game_comment" RENAME CONSTRAINT "patch_comment_parent_id_fkey" TO "game_comment_parent_id_fkey";

ALTER TABLE "game_comment" RENAME CONSTRAINT "patch_comment_patch_id_fkey" TO "game_comment_game_id_fkey";

ALTER TABLE "game_comment" RENAME CONSTRAINT "patch_comment_resource_id_fkey" TO "game_comment_resource_id_fkey";

ALTER TABLE "game_comment" RENAME CONSTRAINT "patch_comment_user_id_fkey" TO "game_comment_user_id_fkey";

ALTER TABLE "game_company" RENAME CONSTRAINT "patch_company_pkey" TO "game_company_pkey";

ALTER TABLE "game_company" RENAME CONSTRAINT "patch_company_user_id_fkey" TO "game_company_user_id_fkey";

ALTER TABLE "game_company_relation" RENAME CONSTRAINT "patch_company_relation_pkey" TO "game_company_relation_pkey";

ALTER TABLE "game_company_relation" RENAME CONSTRAINT "patch_company_relation_company_id_fkey" TO "game_company_relation_company_id_fkey";

ALTER TABLE "game_company_relation" RENAME CONSTRAINT "patch_company_relation_patch_id_fkey" TO "game_company_relation_game_id_fkey";

ALTER TABLE "game_rating" RENAME CONSTRAINT "patch_rating_pkey" TO "game_rating_pkey";

ALTER TABLE "game_rating" RENAME CONSTRAINT "patch_rating_patch_id_fkey" TO "game_rating_game_id_fkey";

ALTER TABLE "game_rating" RENAME CONSTRAINT "patch_rating_user_id_fkey" TO "game_rating_user_id_fkey";

ALTER TABLE "game_rating_like" RENAME CONSTRAINT "patch_rating_like_pkey" TO "game_rating_like_pkey";

ALTER TABLE "game_rating_like" RENAME CONSTRAINT "patch_rating_like_patch_rating_id_fkey" TO "game_rating_like_game_rating_id_fkey";

ALTER TABLE "game_rating_like" RENAME CONSTRAINT "patch_rating_like_user_id_fkey" TO "game_rating_like_user_id_fkey";

ALTER TABLE "game_rating_stat" RENAME CONSTRAINT "patch_rating_stat_pkey" TO "game_rating_stat_pkey";

ALTER TABLE "game_rating_stat" RENAME CONSTRAINT "patch_rating_stat_patch_id_fkey" TO "game_rating_stat_game_id_fkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_pkey" TO "game_report_pkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_comment_id_fkey" TO "game_report_comment_id_fkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_handler_id_fkey" TO "game_report_handler_id_fkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_patch_id_fkey" TO "game_report_game_id_fkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_rating_id_fkey" TO "game_report_rating_id_fkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_reported_user_id_fkey" TO "game_report_reported_user_id_fkey";

ALTER TABLE "game_report" RENAME CONSTRAINT "patch_report_sender_id_fkey" TO "game_report_sender_id_fkey";

ALTER TABLE "game_resource" RENAME CONSTRAINT "patch_resource_pkey" TO "game_resource_pkey";

ALTER TABLE "game_resource" RENAME CONSTRAINT "patch_resource_patch_id_fkey" TO "game_resource_game_id_fkey";

ALTER TABLE "game_resource" RENAME CONSTRAINT "patch_resource_user_id_fkey" TO "game_resource_user_id_fkey";

ALTER TABLE "game_resource_link" RENAME CONSTRAINT "patch_resource_link_pkey" TO "game_resource_link_pkey";

ALTER TABLE "game_resource_link" RENAME CONSTRAINT "patch_resource_link_resource_id_fkey" TO "game_resource_link_resource_id_fkey";

ALTER TABLE "game_tag" RENAME CONSTRAINT "patch_tag_pkey" TO "game_tag_pkey";

ALTER TABLE "game_tag" RENAME CONSTRAINT "patch_tag_user_id_fkey" TO "game_tag_user_id_fkey";

ALTER TABLE "game_tag_relation" RENAME CONSTRAINT "patch_tag_relation_pkey" TO "game_tag_relation_pkey";

ALTER TABLE "game_tag_relation" RENAME CONSTRAINT "patch_tag_relation_patch_id_fkey" TO "game_tag_relation_game_id_fkey";

ALTER TABLE "game_tag_relation" RENAME CONSTRAINT "patch_tag_relation_tag_id_fkey" TO "game_tag_relation_tag_id_fkey";

ALTER TABLE "user_feedback" RENAME CONSTRAINT "user_feedback_patch_id_fkey" TO "user_feedback_game_id_fkey";

ALTER TABLE "user_game_comment_like_relation" RENAME CONSTRAINT "user_patch_comment_like_relation_pkey" TO "user_game_comment_like_relation_pkey";

ALTER TABLE "user_game_comment_like_relation" RENAME CONSTRAINT "user_patch_comment_like_relation_comment_id_fkey" TO "user_game_comment_like_relation_comment_id_fkey";

ALTER TABLE "user_game_comment_like_relation" RENAME CONSTRAINT "user_patch_comment_like_relation_user_id_fkey" TO "user_game_comment_like_relation_user_id_fkey";

ALTER TABLE "user_game_favorite_folder" RENAME CONSTRAINT "user_patch_favorite_folder_pkey" TO "user_game_favorite_folder_pkey";

ALTER TABLE "user_game_favorite_folder" RENAME CONSTRAINT "user_patch_favorite_folder_user_id_fkey" TO "user_game_favorite_folder_user_id_fkey";

ALTER TABLE "user_game_favorite_folder_relation" RENAME CONSTRAINT "user_patch_favorite_folder_relation_pkey" TO "user_game_favorite_folder_relation_pkey";

ALTER TABLE "user_game_favorite_folder_relation" RENAME CONSTRAINT "user_patch_favorite_folder_relation_folder_id_fkey" TO "user_game_favorite_folder_relation_folder_id_fkey";

ALTER TABLE "user_game_favorite_folder_relation" RENAME CONSTRAINT "user_patch_favorite_folder_relation_patch_id_fkey" TO "user_game_favorite_folder_relation_game_id_fkey";

ALTER TABLE "user_game_resource_like_relation" RENAME CONSTRAINT "user_patch_resource_like_relation_pkey" TO "user_game_resource_like_relation_pkey";

ALTER TABLE "user_game_resource_like_relation" RENAME CONSTRAINT "user_patch_resource_like_relation_resource_id_fkey" TO "user_game_resource_like_relation_resource_id_fkey";

ALTER TABLE "user_game_resource_like_relation" RENAME CONSTRAINT "user_patch_resource_like_relation_user_id_fkey" TO "user_game_resource_like_relation_user_id_fkey";

-- 索引
ALTER INDEX "patch_alias_name_idx" RENAME TO "game_alias_name_idx";

ALTER INDEX "patch_alias_patch_id_idx" RENAME TO "game_alias_game_id_idx";

ALTER INDEX "patch_bangumi_id_key" RENAME TO "game_bangumi_id_key";

ALTER INDEX "patch_comment_parent_id_idx" RENAME TO "game_comment_parent_id_idx";

ALTER INDEX "patch_comment_patch_id_parent_id_created_id_idx" RENAME TO "game_comment_game_id_parent_id_created_id_idx";

ALTER INDEX "patch_comment_resource_id_idx" RENAME TO "game_comment_resource_id_idx";

ALTER INDEX "patch_comment_user_id_created_idx" RENAME TO "game_comment_user_id_created_idx";

ALTER INDEX "patch_company_name_key" RENAME TO "game_company_name_key";

ALTER INDEX "patch_company_relation_company_id_idx" RENAME TO "game_company_relation_company_id_idx";

ALTER INDEX "patch_company_relation_patch_id_company_id_key" RENAME TO "game_company_relation_game_id_company_id_key";

ALTER INDEX "patch_company_user_id_idx" RENAME TO "game_company_user_id_idx";

ALTER INDEX "patch_content_limit_id_idx" RENAME TO "game_content_limit_id_idx";

ALTER INDEX "patch_content_limit_idx" RENAME TO "game_content_limit_idx";

ALTER INDEX "patch_created_idx" RENAME TO "game_created_idx";

ALTER INDEX "patch_dlsite_code_key" RENAME TO "game_dlsite_code_key";

ALTER INDEX "patch_favorite_count_idx" RENAME TO "game_favorite_count_idx";

ALTER INDEX "patch_language_idx" RENAME TO "game_language_idx";

ALTER INDEX "patch_platform_idx" RENAME TO "game_platform_idx";

ALTER INDEX "patch_rating_like_patch_rating_id_user_id_key" RENAME TO "game_rating_like_game_rating_id_user_id_key";

ALTER INDEX "patch_rating_like_user_id_idx" RENAME TO "game_rating_like_user_id_idx";

ALTER INDEX "patch_rating_patch_id_idx" RENAME TO "game_rating_game_id_idx";

ALTER INDEX "patch_rating_stat_avg_overall_idx" RENAME TO "game_rating_stat_avg_overall_idx";

ALTER INDEX "patch_rating_stat_count_idx" RENAME TO "game_rating_stat_count_idx";

ALTER INDEX "patch_rating_user_id_patch_id_key" RENAME TO "game_rating_user_id_game_id_key";

ALTER INDEX "patch_released_idx" RENAME TO "game_released_idx";

ALTER INDEX "patch_report_handler_id_idx" RENAME TO "game_report_handler_id_idx";

ALTER INDEX "patch_report_patch_id_idx" RENAME TO "game_report_game_id_idx";

ALTER INDEX "patch_report_reported_user_id_idx" RENAME TO "game_report_reported_user_id_idx";

ALTER INDEX "patch_report_sender_id_idx" RENAME TO "game_report_sender_id_idx";

ALTER INDEX "patch_report_status_target_type_created_idx" RENAME TO "game_report_status_target_type_created_idx";

ALTER INDEX "patch_report_target_type_comment_id_status_idx" RENAME TO "game_report_target_type_comment_id_status_idx";

ALTER INDEX "patch_report_target_type_rating_id_status_idx" RENAME TO "game_report_target_type_rating_id_status_idx";

ALTER INDEX "patch_resource_link_resource_id_sort_order_idx" RENAME TO "game_resource_link_resource_id_sort_order_idx";

ALTER INDEX "patch_resource_link_s3_key_idx" RENAME TO "game_resource_link_s3_key_idx";

ALTER INDEX "patch_resource_patch_id_idx" RENAME TO "game_resource_game_id_idx";

ALTER INDEX "patch_resource_section_status_created_idx" RENAME TO "game_resource_section_status_created_idx";

ALTER INDEX "patch_resource_update_time_idx" RENAME TO "game_resource_update_time_idx";

ALTER INDEX "patch_resource_user_id_status_idx" RENAME TO "game_resource_user_id_status_idx";

ALTER INDEX "patch_steam_id_key" RENAME TO "game_steam_id_key";

ALTER INDEX "patch_tag_count_idx" RENAME TO "game_tag_count_idx";

ALTER INDEX "patch_tag_name_key" RENAME TO "game_tag_name_key";

ALTER INDEX "patch_tag_relation_patch_id_tag_id_key" RENAME TO "game_tag_relation_game_id_tag_id_key";

ALTER INDEX "patch_tag_relation_tag_id_idx" RENAME TO "game_tag_relation_tag_id_idx";

ALTER INDEX "patch_tag_user_id_idx" RENAME TO "game_tag_user_id_idx";

ALTER INDEX "patch_type_idx" RENAME TO "game_type_idx";

ALTER INDEX "patch_unique_id_key" RENAME TO "game_unique_id_key";

ALTER INDEX "patch_user_id_idx" RENAME TO "game_user_id_idx";

ALTER INDEX "patch_vndb_id_solo_key" RENAME TO "game_vndb_id_solo_key";

ALTER INDEX "patch_vndb_id_vndb_relation_id_key" RENAME TO "game_vndb_id_vndb_relation_id_key";

ALTER INDEX "patch_vndb_relation_id_solo_key" RENAME TO "game_vndb_relation_id_solo_key";

ALTER INDEX "upffr_folder_created_id_idx" RENAME TO "ugffr_folder_created_id_idx";

ALTER INDEX "upffr_patch_id_idx" RENAME TO "ugffr_game_id_idx";

ALTER INDEX "user_feedback_patch_id_idx" RENAME TO "user_feedback_game_id_idx";

ALTER INDEX "user_patch_comment_like_relation_comment_id_idx" RENAME TO "user_game_comment_like_relation_comment_id_idx";

ALTER INDEX "user_patch_comment_like_relation_user_id_comment_id_key" RENAME TO "user_game_comment_like_relation_user_id_comment_id_key";

ALTER INDEX "user_patch_favorite_folder_relation_folder_id_patch_id_key" RENAME TO "user_game_favorite_folder_relation_folder_id_game_id_key";

ALTER INDEX "user_patch_favorite_folder_user_id_name_key" RENAME TO "user_game_favorite_folder_user_id_name_key";

ALTER INDEX "user_patch_resource_like_relation_resource_id_idx" RENAME TO "user_game_resource_like_relation_resource_id_idx";

ALTER INDEX "user_patch_resource_like_relation_user_id_resource_id_key" RENAME TO "user_game_resource_like_relation_user_id_resource_id_key";

-- 触发器与它们的函数。改名之后函数体还写着旧名, 引用了旧名的 9 个重建
ALTER TRIGGER patch_comment_count_trg ON "game_comment" RENAME TO game_comment_count_trg;

ALTER TRIGGER patch_company_count_trg_del ON "game_company_relation" RENAME TO game_company_count_trg_del;

ALTER TRIGGER patch_company_count_trg_ins ON "game_company_relation" RENAME TO game_company_count_trg_ins;

ALTER TRIGGER patch_company_count_trg_upd ON "game_company_relation" RENAME TO game_company_count_trg_upd;

ALTER TRIGGER patch_favorite_count_trg ON "user_game_favorite_folder_relation" RENAME TO game_favorite_count_trg;

ALTER TRIGGER patch_released_sort_trg ON "game" RENAME TO game_released_sort_trg;

ALTER TRIGGER patch_resource_count_trg ON "game_resource" RENAME TO game_resource_count_trg;

ALTER TRIGGER patch_tag_blocked_ids_trg_del ON "game_tag" RENAME TO game_tag_blocked_ids_trg_del;

ALTER TRIGGER patch_tag_count_trg_del ON "game_tag_relation" RENAME TO game_tag_count_trg_del;

ALTER TRIGGER patch_tag_count_trg_ins ON "game_tag_relation" RENAME TO game_tag_count_trg_ins;

ALTER TRIGGER patch_tag_count_trg_upd ON "game_tag_relation" RENAME TO game_tag_count_trg_upd;

ALTER FUNCTION patch_comment_count_trg() RENAME TO game_comment_count_trg;

ALTER FUNCTION patch_company_count_trg_del() RENAME TO game_company_count_trg_del;

ALTER FUNCTION patch_company_count_trg_ins() RENAME TO game_company_count_trg_ins;

ALTER FUNCTION patch_company_count_trg_upd() RENAME TO game_company_count_trg_upd;

ALTER FUNCTION patch_favorite_count_trg() RENAME TO game_favorite_count_trg;

ALTER FUNCTION patch_released_sort_trg() RENAME TO game_released_sort_trg;

ALTER FUNCTION patch_resource_count_trg() RENAME TO game_resource_count_trg;

ALTER FUNCTION patch_tag_blocked_ids_trg_del() RENAME TO game_tag_blocked_ids_trg_del;

ALTER FUNCTION patch_tag_count_trg_del() RENAME TO game_tag_count_trg_del;

ALTER FUNCTION patch_tag_count_trg_ins() RENAME TO game_tag_count_trg_ins;

ALTER FUNCTION patch_tag_count_trg_upd() RENAME TO game_tag_count_trg_upd;

CREATE OR REPLACE FUNCTION game_comment_count_trg() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 0 AND NEW.resource_id IS NULL THEN
      UPDATE "game" SET comment_count = comment_count + 1 WHERE id = NEW.game_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 0 AND OLD.resource_id IS NULL THEN
      UPDATE "game" SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.game_id;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.game_id IS DISTINCT FROM OLD.game_id THEN
      IF OLD.status = 0 AND OLD.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.game_id;
      END IF;
      IF NEW.status = 0 AND NEW.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = comment_count + 1 WHERE id = NEW.game_id;
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 0 AND NEW.status <> 0 AND NEW.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = NEW.game_id;
      ELSIF OLD.status <> 0 AND NEW.status = 0 AND NEW.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = comment_count + 1 WHERE id = NEW.game_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_company_count_trg_del() RETURNS trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT company_id AS fk, COUNT(*)::int AS c
    FROM old_rows GROUP BY company_id ORDER BY company_id
  LOOP
    UPDATE "game_company" SET count = GREATEST(count - r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_company_count_trg_ins() RETURNS trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT company_id AS fk, COUNT(*)::int AS c
    FROM new_rows GROUP BY company_id ORDER BY company_id
  LOOP
    UPDATE "game_company" SET count = count + r.c WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_company_count_trg_upd() RETURNS trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT fk, SUM(delta)::int AS c
    FROM (
      SELECT o.company_id AS fk, -1 AS delta
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.company_id IS DISTINCT FROM n.company_id
      UNION ALL
      SELECT n.company_id, 1
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.company_id IS DISTINCT FROM n.company_id
    ) s
    GROUP BY fk ORDER BY fk
  LOOP
    UPDATE "game_company" SET count = GREATEST(count + r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_favorite_count_trg() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "game" SET favorite_count = favorite_count + 1 WHERE id = NEW.game_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "game" SET favorite_count = GREATEST(favorite_count - 1, 0) WHERE id = OLD.game_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' AND NEW.game_id IS DISTINCT FROM OLD.game_id THEN
    UPDATE "game" SET favorite_count = GREATEST(favorite_count - 1, 0) WHERE id = OLD.game_id;
    UPDATE "game" SET favorite_count = favorite_count + 1 WHERE id = NEW.game_id;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_resource_count_trg() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 0 THEN
      UPDATE "game" SET resource_count = resource_count + 1 WHERE id = NEW.game_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 0 THEN
      UPDATE "game" SET resource_count = GREATEST(resource_count - 1, 0) WHERE id = OLD.game_id;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.game_id IS DISTINCT FROM OLD.game_id THEN
      IF OLD.status = 0 THEN
        UPDATE "game" SET resource_count = GREATEST(resource_count - 1, 0) WHERE id = OLD.game_id;
      END IF;
      IF NEW.status = 0 THEN
        UPDATE "game" SET resource_count = resource_count + 1 WHERE id = NEW.game_id;
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 0 AND NEW.status <> 0 THEN
        UPDATE "game" SET resource_count = GREATEST(resource_count - 1, 0) WHERE id = NEW.game_id;
      ELSIF OLD.status <> 0 AND NEW.status = 0 THEN
        UPDATE "game" SET resource_count = resource_count + 1 WHERE id = NEW.game_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_tag_count_trg_del() RETURNS trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tag_id AS fk, COUNT(*)::int AS c
    FROM old_rows GROUP BY tag_id ORDER BY tag_id
  LOOP
    UPDATE "game_tag" SET count = GREATEST(count - r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_tag_count_trg_ins() RETURNS trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tag_id AS fk, COUNT(*)::int AS c
    FROM new_rows GROUP BY tag_id ORDER BY tag_id
  LOOP
    UPDATE "game_tag" SET count = count + r.c WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION game_tag_count_trg_upd() RETURNS trigger AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT fk, SUM(delta)::int AS c
    FROM (
      SELECT o.tag_id AS fk, -1 AS delta
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.tag_id IS DISTINCT FROM n.tag_id
      UNION ALL
      SELECT n.tag_id, 1
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.tag_id IS DISTINCT FROM n.tag_id
    ) s
    GROUP BY fk ORDER BY fk
  LOOP
    UPDATE "game_tag" SET count = GREATEST(count + r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- 兼容视图
CREATE VIEW "patch" AS
SELECT "id", "unique_id", "name", "vndb_id", "banner", "introduction", "released", "content_limit", "status", "download", "view", "type", "language", "engine", "platform", "user_id", "created", "updated", "resource_update_time", "dlsite_code", "vndb_relation_id", "bangumi_id", "steam_id", "comment_count", "favorite_count", "resource_count", "released_sort", "official_link"
FROM "game";

CREATE VIEW "patch_alias" AS
SELECT "id", "name", "game_id" AS "patch_id", "created", "updated"
FROM "game_alias";

CREATE VIEW "patch_comment" AS
SELECT "id", "content", "edit", "parent_id", "user_id", "game_id" AS "patch_id", "created", "updated", "content_html", "content_html_version", "is_spoiler", "status", "resource_id"
FROM "game_comment";

CREATE VIEW "patch_company" AS
SELECT "id", "name", "introduction", "count", "primary_language", "official_website", "parent_brand", "alias", "user_id", "created", "updated"
FROM "game_company";

CREATE VIEW "patch_company_relation" AS
SELECT "id", "game_id" AS "patch_id", "company_id", "created", "updated"
FROM "game_company_relation";

CREATE VIEW "patch_rating" AS
SELECT "id", "recommend", "overall", "play_status", "short_summary", "spoiler_level", "user_id", "game_id" AS "patch_id", "created", "updated", "status"
FROM "game_rating";

CREATE VIEW "patch_rating_like" AS
SELECT "id", "game_rating_id" AS "patch_rating_id", "user_id", "created", "updated"
FROM "game_rating_like";

CREATE VIEW "patch_rating_stat" AS
SELECT "game_id" AS "patch_id", "avg_overall", "count", "rec_strong_no", "rec_no", "rec_neutral", "rec_yes", "rec_strong_yes", "o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8", "o9", "o10", "created", "updated"
FROM "game_rating_stat";

CREATE VIEW "patch_report" AS
SELECT "id", "target_type", "status", "reason", "handler_reply", "handled_at", "sender_id", "reported_user_id", "handler_id", "game_id" AS "patch_id", "comment_id", "rating_id", "created", "updated"
FROM "game_report";

CREATE VIEW "patch_resource" AS
SELECT "id", "section", "name", "note", "type", "language", "platform", "download", "status", "user_id", "game_id" AS "patch_id", "created", "updated", "emulator_type", "model_name"
FROM "game_resource";

CREATE VIEW "patch_resource_link" AS
SELECT "id", "storage", "size", "code", "password", "hash", "content", "sort_order", "download", "resource_id", "created", "updated", "s3_key"
FROM "game_resource_link";

CREATE VIEW "patch_tag" AS
SELECT "id", "name", "introduction", "count", "alias", "user_id", "created", "updated", "source", "vndb_category", "vndb_original_name", "vndb_rating", "vndb_spoiler"
FROM "game_tag";

CREATE VIEW "patch_tag_relation" AS
SELECT "id", "game_id" AS "patch_id", "tag_id", "created", "updated"
FROM "game_tag_relation";

CREATE VIEW "user_patch_comment_like_relation" AS
SELECT "id", "user_id", "comment_id", "created", "updated"
FROM "user_game_comment_like_relation";

CREATE VIEW "user_patch_favorite_folder" AS
SELECT "id", "name", "description", "is_public", "user_id", "created", "updated"
FROM "user_game_favorite_folder";

CREATE VIEW "user_patch_favorite_folder_relation" AS
SELECT "id", "folder_id", "game_id" AS "patch_id", "created", "updated"
FROM "user_game_favorite_folder_relation";

CREATE VIEW "user_patch_resource_like_relation" AS
SELECT "id", "user_id", "resource_id", "created", "updated"
FROM "user_game_resource_like_relation";

-- 表名不变的两张表: 旧列名由触发器同步
ALTER TABLE "search_outbox" ADD COLUMN     "patch_id" INTEGER;

ALTER TABLE "user_feedback" ADD COLUMN     "patch_id" INTEGER;

UPDATE "search_outbox" SET "patch_id" = "game_id";

UPDATE "user_feedback" SET "patch_id" = "game_id" WHERE "game_id" IS NOT NULL;

CREATE UNIQUE INDEX "search_outbox_patch_id_key" ON "search_outbox"("patch_id");

CREATE FUNCTION search_outbox_legacy_patch_id_ins() RETURNS trigger AS $$
BEGIN
  IF TG_WHEN = 'BEFORE' THEN
    NEW.game_id := COALESCE(NEW.game_id, NEW.patch_id);
    RETURN NEW;
  END IF;
  UPDATE "search_outbox" SET patch_id = game_id WHERE game_id = NEW.game_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER search_outbox_legacy_patch_id_before_ins
BEFORE INSERT ON "search_outbox"
FOR EACH ROW EXECUTE FUNCTION search_outbox_legacy_patch_id_ins();

CREATE TRIGGER search_outbox_legacy_patch_id_after_ins
AFTER INSERT ON "search_outbox"
FOR EACH ROW WHEN (NEW.patch_id IS NULL)
EXECUTE FUNCTION search_outbox_legacy_patch_id_ins();

CREATE TRIGGER legacy_patch_id_sync
BEFORE INSERT OR UPDATE OF game_id, patch_id
ON "user_feedback"
FOR EACH ROW EXECUTE FUNCTION legacy_patch_id_sync();
