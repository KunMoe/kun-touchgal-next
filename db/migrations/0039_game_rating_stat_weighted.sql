-- phase: pre
-- lock_timeout: 1s
-- game_rating_stat.weighted: 「评分」排序键 (贝叶斯平均), 只由本触发器维护, 应用层不写。
-- 原先直接比算术平均 avg_overall, 有评分的作品里三成多只有 1 票, 标签页与会社页的前排多是一两票的
-- 满分作品。这里给每部作品垫上 10 票、每票 6.87 分 (各作品平均分的平均, 本地库副本 2026-12-27 实测
-- 6.875): 票数少的靠向 6.87, 票数越多越接近自己的平均分。没有评分的写 0, 否则它们会排到中间。
-- 页面显示的仍是 avg_overall。改这两个数要另写迁移: CREATE OR REPLACE 函数, 再照本文件末尾回填。
-- 算式只有函数体这一份 (scripts/db/lib/derivedColumns.ts 的只读对账有一份逐字副本, 由单测守护)。
-- 触发器也监听 weighted 本身: 手工改它也会被重算回来。
--
-- 用触发器而不写进 server/game/rating/stat.ts 的 upsert: 迁移执行到切换完成之间、以及回滚之后,
-- 写统计行的是不认识这一列的旧代码, 只有库里算才不会留下过时的值, 也就不用再补一次回填。
--
-- 为什么是 pre: 新代码按这一列排序, 它必须先于新构建存在。旧代码不认识它, 多出来不影响
-- (它的语句只列自己知道的列)。
-- 锁: 对 game_rating_stat 取 ACCESS EXCLUSIVE, 从加列持有到回填提交。作品卡片都读这张表, 等锁时
-- 后面的读也跟着排队, 所以等锁只给 1s, 拿不到就整个文件回滚、由执行器重试。本地库副本 (14937 行,
-- 回填其中有评分的 8552 行) 整个文件约 0.07 秒。不碰别的表, 没有锁序问题。
-- 回滚影响: 无。旧代码照常按 avg_overall 排序, 触发器照常维护这一列。

ALTER TABLE "game_rating_stat" ADD COLUMN     "weighted" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE FUNCTION game_rating_stat_weighted_trg() RETURNS trigger AS $$
BEGIN
  NEW.weighted :=
    CASE WHEN NEW.count > 0
      THEN (NEW.count * NEW.avg_overall + 10 * 6.87) / (NEW.count + 10)
      ELSE 0
    END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER game_rating_stat_weighted_trg
BEFORE INSERT OR UPDATE OF avg_overall, count, weighted
ON "game_rating_stat"
FOR EACH ROW EXECUTE FUNCTION game_rating_stat_weighted_trg();

UPDATE "game_rating_stat" SET count = count WHERE count > 0;
