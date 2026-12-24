-- phase: post
-- lock_timeout: 1s
-- 游戏条目改名 (0035、0036) 的收尾: 删掉给旧构建与回滚留的兼容物, 即 17 个旧表名的视图、三张表上的旧列
-- patch_id (search_outbox 的唯一索引随列一起删), 以及同步它们的触发器与函数。代码从 0036 那一版起
-- 就不读写它们。不写 IF EXISTS 与 CASCADE: 对象不在, 或还有别的东西依赖它们时, 停下来看原因。
--
-- 为什么是 post: 切换之前在线的构建要是还用旧名, 得等它换下来。
-- 锁: 只改元数据。对三张表取 ACCESS EXCLUSIVE, 拿到之后一瞬; 每张最多等 1s, 拿不到就整个文件回滚重试。
-- 回滚影响: 不能再回到 0036 之前的构建, 那些版本按旧名读写, 整站不可用。上一个版本 (0036 起的构建)
-- 不受影响。盘上可能还留着一个更早的发布, 连续回滚两次会选到它: 部署之后用 pnpm deploy:list 核对。

DROP VIEW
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
  "user_patch_resource_like_relation";

DROP TRIGGER legacy_patch_id_sync ON "moderation_task";

DROP TRIGGER legacy_patch_id_sync ON "user_feedback";

DROP TRIGGER search_outbox_legacy_patch_id_before_ins ON "search_outbox";

DROP TRIGGER search_outbox_legacy_patch_id_after_ins ON "search_outbox";

DROP FUNCTION legacy_patch_id_sync();

DROP FUNCTION search_outbox_legacy_patch_id_ins();

ALTER TABLE "moderation_task" DROP COLUMN "patch_id";

ALTER TABLE "user_feedback" DROP COLUMN "patch_id";

ALTER TABLE "search_outbox" DROP COLUMN "patch_id";
