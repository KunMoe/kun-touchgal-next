-- `prisma migrate diff` (现网 → prisma/schema) 的已知噪音, 逐字列出; `pnpm db:verify --prisma`
-- 把它们扣掉之后必须为空。这里列出的语句若不再出现, 同样判为失败: 噪音消失或变形后
-- 还留着白名单, 就成了漂移检查的盲区。
--
-- game_released_idx: Prisma 认不出 varchar 列上的 text_pattern_ops 操作符类, 每次比对
-- 都想删掉重建。库里的索引本身是对的, 不要动它, 也不要改 schema 去迁就。

DROP INDEX "game_released_idx";
CREATE INDEX "game_released_idx" ON "game"("released" text_pattern_ops);

-- 旧列名 patch_id 的兼容列 (迁移 0035、0036): 表名没变的三张表靠触发器让新旧两个列名同时可用, schema 里
-- 不声明它们。收尾迁移删掉兼容视图时一起删, 这四条随之移走。

DROP INDEX "search_outbox_patch_id_key";
ALTER TABLE "moderation_task" DROP COLUMN "patch_id";
ALTER TABLE "search_outbox" DROP COLUMN "patch_id";
ALTER TABLE "user_feedback" DROP COLUMN "patch_id";
