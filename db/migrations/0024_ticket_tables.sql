-- phase: pre
-- lock_timeout: 1s
-- 工单的两张表 (T43): 创作者申请 creator_application 与用户反馈 user_feedback, 判定、提交与
-- 列表在 server/ticket/, 后台的处理在各自的 route 文件。此前两者寄居在 user_message 里: 靠 type 加
-- sender_id 是否为空与通知区分, status 一列在通知、申请、反馈上各有一套意思, 反馈的游戏与正文
-- 拼成一段文本、处理时再反解 (P06-04 的丢段就出在反解上)。存量由 0025 (pre) 搬过来, 0026 (post) 补上切换之前旧代码
-- 新写的与新处理的, 0027 (post) 再把已经搬过去的旧工单行从 user_message 里删掉。
-- legacy_message_id 记搬迁来源行的 id, 唯一索引让两次搬迁可以重复执行; 刻意不设外键
-- (登记在 prisma/__tests__/soft-reference-allowlist.test.ts)。
--
-- 为什么是 pre: 新表, 新代码一上线就读写它们; 旧代码不认识它们, 多出来不影响。
-- 锁: 新表本身没有数据。外键的 ADD CONSTRAINT 对被引用的 user、patch 表取 SHARE ROW EXCLUSIVE
-- (挡写不挡读), 新表为空, 校验是瞬时的, 锁持有到本文件提交。先拿到 user 的锁、再排队等 patch 的
-- 锁时, 写 user 的语句 (登录、签到、萌萌点) 都排在后面, 所以等锁只给 1s: 拿不到就整个文件回滚、
-- 由执行器重试 (共 3 次), 都拿不到则部署在切换之前中止, 重跑即可。搬迁放在单独的 0025 里, 不在
-- 这把锁下扫描 user_message。
-- 回滚影响: 只能回退代码, 回滚到的提交必须保留本文件与 0025–0027、prisma/schema/ticket.prisma、
-- user / patch 模型上的反向关系、server/account/userReferences.ts 里的四条登记 (去掉本文件, 部署会
-- 因台账里的 0024 找不到文件而中止; 去掉模型, 构建之前的校验会报库里多出两张表)。回到旧代码后
-- 两张表没人读写, 旧代码照旧读写 user_message 里的工单 (0027 执行过的话, 那里只剩回滚期间新写的):
-- 新代码期间提交的申请与反馈旧代码看不到, 新代码处理过的工单在旧代码里仍显示未处理: 再处理一次会给用户再发一条通知, 在旧后台拒绝一条
-- 新代码已经通过的申请, 会给已经是创作者的人发「未通过」(拒绝不降级)。回滚之后再升级, 0025、0026
-- 已在台账里不会再执行: 在再升级的切换完成之后 (旧代码已经停写) 手工重跑一次 0026 的语句, 把回滚
-- 期间旧代码写的、处理的工单补过来; 想缩短后台看不见它们的时间, 可以切换之前先跑一次、切换之后
-- 再跑一次 (语句可重复执行)。

CREATE TABLE "creator_application" (
    "id" SERIAL NOT NULL,
    "status" VARCHAR(107) NOT NULL DEFAULT 'pending',
    "reason" VARCHAR(1007) NOT NULL DEFAULT '',
    "user_id" INTEGER NOT NULL,
    "handler_id" INTEGER,
    "handled_at" TIMESTAMP(3),
    "legacy_message_id" INTEGER,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "creator_application_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_feedback" (
    "id" SERIAL NOT NULL,
    "content" VARCHAR(5000) NOT NULL,
    "status" VARCHAR(107) NOT NULL DEFAULT 'open',
    "handler_reply" VARCHAR(5000) NOT NULL DEFAULT '',
    "user_id" INTEGER NOT NULL,
    "patch_id" INTEGER,
    "handler_id" INTEGER,
    "handled_at" TIMESTAMP(3),
    "legacy_message_id" INTEGER,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_feedback_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "creator_application_legacy_message_id_key" ON "creator_application"("legacy_message_id");

CREATE INDEX "creator_application_user_id_idx" ON "creator_application"("user_id");

CREATE INDEX "creator_application_handler_id_idx" ON "creator_application"("handler_id");

CREATE UNIQUE INDEX "user_feedback_legacy_message_id_key" ON "user_feedback"("legacy_message_id");

CREATE INDEX "user_feedback_user_id_idx" ON "user_feedback"("user_id");

CREATE INDEX "user_feedback_patch_id_idx" ON "user_feedback"("patch_id");

CREATE INDEX "user_feedback_handler_id_idx" ON "user_feedback"("handler_id");

ALTER TABLE "creator_application" ADD CONSTRAINT "creator_application_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "creator_application" ADD CONSTRAINT "creator_application_handler_id_fkey" FOREIGN KEY ("handler_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_patch_id_fkey" FOREIGN KEY ("patch_id") REFERENCES "patch"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_handler_id_fkey" FOREIGN KEY ("handler_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
