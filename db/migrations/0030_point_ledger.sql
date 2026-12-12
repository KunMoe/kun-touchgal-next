-- phase: pre
-- lock_timeout: 1s
-- 萌萌点流水 point_ledger (收支明细)。user.moemoepoint 仍是余额, 守卫与 CAS 只读它; 每次改余额,
-- server/points/account.ts 在同一个事务里写一行 (user_id, delta, reason, created), 只记原因类别、
-- 不记来源对象。存量由 0032 (post) 的期初结转补齐, 之后 moemoepoint = SUM(delta) 对每个用户成立。
-- 索引 (user_id, id): 收支明细按用户取、按 id 倒序分页, 计数也走它; 同时是外键列的索引
-- (prisma/__tests__/user-fk-index.test.ts)。reason 不加 CHECK, 取值表在 constants/points.ts。
--
-- 为什么是 pre: 新表, 新代码一上线就写它; 旧代码不认识它, 多出来不影响。
-- 锁: 新表为空。外键的 ADD CONSTRAINT 对 user 取 SHARE ROW EXCLUSIVE (挡写不挡读), 持有到本文件
-- 提交; 写 user 的语句 (登录、签到、萌萌点) 都排在它后面, 所以等锁只给 1s: 拿不到就整个文件回滚、
-- 由执行器重试 (共 3 次), 都拿不到则部署在切换之前中止, 重跑即可。
-- 回滚影响: 只能回退代码, 回滚到的提交必须保留本文件与 0031、0032、prisma/schema/point.prisma、
-- user 模型上的反向关系、server/account/userReferences.ts 里的登记 (去掉本文件, 部署会因台账里的
-- 0030 找不到文件而中止; 去掉模型, 构建之前的校验会报库里多出一张表)。回到不写流水的代码后表照旧
-- 存在、没人写, 删号照旧经外键级联清掉流水; 其间的余额变动没有流水, 再升级之后手工重跑 0032 的
-- 语句, 补成新的一行期初结转。

CREATE TABLE "point_ledger" (
    "id" SERIAL NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" VARCHAR(107) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "point_ledger_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "point_ledger_user_id_id_idx" ON "point_ledger"("user_id", "id");

ALTER TABLE "point_ledger" ADD CONSTRAINT "point_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
