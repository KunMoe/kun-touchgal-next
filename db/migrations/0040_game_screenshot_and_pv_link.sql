-- phase: pre
-- lock_timeout: 1s
-- 游戏截图与 PV 从简介里拆出来的落点。此前「游戏介绍」「游戏截图」「PV鉴赏」是发布者在简介 markdown 里
-- 用三个二级标题手工分出来的三段 (仓库里没有生成它的模板); 拆开之后作品页是三个独立的模块:
--   - game.introduction 只留「游戏介绍」的正文
--   - game_screenshot 一行一张截图, 按 id 升序显示。url 存公开地址 (同 game.banner 的做法): 本站上传的
--     落在 patch/{game_id}/screenshot/ 下, 从简介搬来的存量是当时填的图床地址
--   - game.pv_link 是 PV 视频文件的地址, 一个作品一条 (存量里没有带两个视频的条目)
-- 存量由一次性脚本 migration/introSections/ 从简介里搬过来, 那一步人工执行, 不在迁移里: 认段要
-- 逐条核对原文 (认不出的整条不动), 还要留逐条备份。脚本跑之前, 新代码把还带着三个标题的简介照原样
-- 渲染在「游戏介绍」模块里 (模块自己的标题下面多一个简介里写的同名标题), 另两个模块没有内容时不出现。
--
-- VarChar(1007) 与 banner、official_link 同宽; 本地库副本 (2026-12-30, 14937 条) 里最长的图片地址
-- 183 个字符, 视频地址 249 个字符。
-- game_screenshot 只按 game_id 读, 所以只有这一个索引。
--
-- 为什么是 pre: 新代码读写这张表与这一列, 它们必须先于新构建存在。旧代码不认识它们, 多出来不影响
-- (它的语句只列自己知道的列)。
-- 锁: 加可空列只改元数据, 对 game 取 ACCESS EXCLUSIVE; 建外键再对 game 取 SHARE ROW EXCLUSIVE (新表是
-- 空的, 校验不扫行)。两把都持有到提交。game 是读写最密的表, 排队等锁的时候后面读它的语句都跟着排队,
-- 所以等锁只给 1s: 拿不到就整个文件回滚、由执行器重试。
-- 回滚影响: 回到旧构建后新表与新列没人读写。一次性脚本跑过之后简介里的「游戏截图」「PV鉴赏」两段已经
-- 删掉, 旧页面不显示它们, 要等重新发布才回来 (数据都在新表与新列里, 简介原文另有逐条备份)。回滚到的
-- 提交必须保留本文件与 prisma/schema/game.prisma 里的这张表和这一列 (只回退代码), 否则部署会因台账
-- 对不上或库里多出对象而在构建之前中止。

CREATE TABLE "public"."game_screenshot" (
  "created" timestamp(3) DEFAULT (now()) NOT NULL,
  "game_id" int4 NOT NULL,
  "id" SERIAL NOT NULL,
  "url" character varying(1007) NOT NULL,
  PRIMARY KEY ("id")
);

ALTER TABLE "public"."game" ADD COLUMN "pv_link" character varying(1007);

CREATE INDEX "game_screenshot_game_id_idx" ON "public"."game_screenshot" ("game_id");

ALTER TABLE "public"."game_screenshot"
ADD CONSTRAINT "game_screenshot_game_id_fkey"
FOREIGN KEY ("game_id")
REFERENCES "public"."game" ("id")
ON DELETE CASCADE;
