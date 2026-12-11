-- phase: pre
-- lock_timeout: 1s
-- 游戏条目的官方购买链接。正版购买入口此前写在简介 markdown 末尾的「支持正版」段里 (一条 kun-link
-- 短代码), 与条目上已有的 dlsite_code / steam_id 重复, 也拼不出带推广 ID 的地址。页头的「购买」菜单
-- 从 dlsite_code、steam_id 与这一列取值; 存量由一次性脚本 migration/purchaseSection/ 从简介里搬过来
-- (DLsite / Steam 的链接并进已有的两列, 其余网址进这一列), 那一步人工执行, 不在迁移里。
-- VarChar(1007) 与 banner、name 同宽; 存量里最长的链接 351 个字符。不建索引: 只随条目读出, 不按它查。
--
-- 为什么是 pre: 新代码读写 official_link, 列必须先于新构建存在。旧代码不认识它, 多出来不影响
-- (它的语句只列自己知道的列)。
-- 锁: 加可空列只改元数据, 不重写表。对 patch 取 ACCESS EXCLUSIVE, 持有到提交; patch 是读写最密的表,
-- 排队等这把锁的时候后面所有读它的语句都跟着排队, 所以等锁只给 1s: 拿不到就整个文件回滚、由执行器
-- 重试, 都拿不到则部署在切换之前中止, 重跑即可。
-- 回滚影响: 回到旧构建后这一列没人读写, 已搬进来的链接留在列里, 旧页面不显示它们 (一次性脚本跑过
-- 之后简介里的「支持正版」段也已经删掉, 购买入口要等重新发布才回来)。回滚到的提交必须保留本文件与
-- prisma/schema/patch.prisma 里的这一列 (只回退代码), 否则部署会因台账对不上或库里多出一列而在构建
-- 之前中止。

ALTER TABLE "patch" ADD COLUMN     "official_link" VARCHAR(1007);
