-- phase: post
-- 会话两端的顺序入库 (T70 S0)。user_conversation 的 @@unique([user_a_id, user_b_id]) 让一对用户
-- 只有一个会话, 前提是两端按 id 升序存、且不相等。这条规则此前只由应用层的排序与「不能和自己
-- 创建会话」的守卫维持, 库不约束: P08-02 就是 a = b 的行进了库 (小数 targetUserId 被 Prisma
-- 截断后绕过守卫), 发送端递增 b 那一列、已读端清零 a 那一列, 这个人的私信角标再也清不掉。
-- 入口现在有 kunId 的整数校验与 toConversationEnds (app/api/message/conversation/service.ts),
-- 这条约束兜住以后的后台路径、脚本与漏改的入口: 违例的写入在提交时被拒 (23514; adapter 没有
-- 专门的映射, 表现为 500), 发起私聊扣的萌萌点在同一个事务里一起回滚。
-- PSL 写不了 CHECK, Prisma 的差异比对也看不见它, 定义由 db/objects.snapshot.sql 记录。
--
-- 为什么是 post: 应用代码不依赖这条约束 (入口先拒), 新旧构建都只写升序且不等的两端。写成 pre
-- 的话, 生产上只要有一条存量违例, 部署就在切换之前中止, 同一版的其它改动跟着发不出去; 写成
-- post, 违例只挡住加约束 (退出码 2, 新构建已经上线)。
-- 它没通过时会留在待执行: 之后再合入的 pre 迁移会被 pending-post-before-pre 挡住, 要尽快裁定。
-- 存量违例只可能是 a = b 的自聊行 (两处写入都先排序, 截断产生不了 a > b)。列出它们:
--   SELECT id, user_a_id, user_b_id, created FROM user_conversation WHERE user_a_id >= user_b_id;
-- 怎么处置由所有者裁定: 删掉这些会话 (消息随之级联删除)、是否给发起人退还发起私聊扣的萌萌点。
-- 处置之后重跑 `pnpm db:migrate --phase post` 与 `pnpm db:verify --prisma`。
-- 锁: ADD CONSTRAINT 对 user_conversation 取 ACCESS EXCLUSIVE 并扫一遍全表, 持有到提交, 期间
-- 会话的读写排队; 表很小 (本地的生产副本 472 行)。拿不到锁时按 tx 文件默认的 lock_timeout
-- 失败, 重跑即可。
-- 回滚影响: 无。旧构建同样只写升序且不等的两端。

DO $$
DECLARE
  bad_rows int;
BEGIN
  SELECT COUNT(*) INTO bad_rows FROM "user_conversation" WHERE "user_a_id" >= "user_b_id";

  IF bad_rows > 0 THEN
    RAISE EXCEPTION 'user_conversation 里有 % 行两端不是升序 (自聊会话)', bad_rows
      USING HINT = '先由所有者裁定这些会话的处置再重跑, 查询与办法见 db/migrations/0028_user_conversation_ends_ordered.sql 文件头';
  END IF;
END
$$;

ALTER TABLE "user_conversation"
  ADD CONSTRAINT "user_conversation_ends_ordered" CHECK ("user_a_id" < "user_b_id");
