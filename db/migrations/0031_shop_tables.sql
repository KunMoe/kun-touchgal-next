-- phase: pre
-- lock_timeout: 1s
-- 萌萌点商店的三张表: 商品 shop_offer、兑换码池 shop_code、订单 shop_order (prisma/schema/shop.prisma)。
-- 购买先在买家自己的 user 行上扣萌萌点 (server/points/account.ts 的 spendOnShopOrder), 再以
-- FOR UPDATE SKIP LOCKED 认领一枚码, 最后写订单 (server/db/locks.ts 的 LOCK_PROTOCOL 规则 G)。
-- 兑换码全局唯一; claimed_at 是卖出标记, 已认领的码永不删除 (订单对码与商品都是 RESTRICT)。
-- 索引 shop_code (offer_id, claimed_at, id): 认领按「这个商品下 claimed_at 为空的、id 最小的一枚」取。
-- shop_offer 的列上不设唯一约束: 后台改商品必须是非键 UPDATE, 才与下单外键检查取的 KEY SHARE 相容。
--
-- 为什么是 pre: 新表, 新代码一上线就读写它们; 旧代码不认识它们, 多出来不影响。
-- 锁: 新表本身没有数据。shop_order 指向 user 的外键 ADD CONSTRAINT 对 user 取 SHARE ROW EXCLUSIVE
-- (挡写不挡读), 新表为空, 校验是瞬时的, 锁持有到本文件提交。写 user 的语句 (登录、签到、萌萌点)
-- 都排在它后面, 所以等锁只给 1s: 拿不到就整个文件回滚、由执行器重试 (共 3 次), 都拿不到则部署在
-- 切换之前中止, 重跑即可。其余外键只指向本文件新建的表。
-- 回滚影响: 只能回退代码, 回滚到的提交必须保留本文件、prisma/schema/shop.prisma、user 模型上的
-- 反向关系、server/account/userReferences.ts 里的登记 (去掉本文件, 部署会因台账里的 0031 找不到
-- 文件而中止; 去掉模型, 构建之前的校验会报库里多出三张表)。回到旧代码后商店页与后台入口消失,
-- 商品、码池与订单原样保留, 已扣的萌萌点与已发的码不受影响, 用户暂时看不到「我的物品」; 账号删除
-- 照常由库里的外键级联删掉该用户的订单, 码保持已认领。

CREATE TABLE "shop_offer" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(107) NOT NULL,
    "description" VARCHAR(1007) NOT NULL DEFAULT '',
    "price" INTEGER NOT NULL,
    "limit_quantity" INTEGER NOT NULL DEFAULT 0,
    "limit_period" VARCHAR(107) NOT NULL DEFAULT 'lifetime',
    "on_sale" BOOLEAN NOT NULL DEFAULT false,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_offer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shop_code" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMP(3),
    "claimed_at" TIMESTAMP(3),
    "offer_id" INTEGER NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_code_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shop_order" (
    "id" SERIAL NOT NULL,
    "price" INTEGER NOT NULL,
    "request_key" VARCHAR(64) NOT NULL,
    "user_id" INTEGER NOT NULL,
    "offer_id" INTEGER NOT NULL,
    "code_id" INTEGER NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_order_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shop_code_code_key" ON "shop_code"("code");

CREATE INDEX "shop_code_offer_id_claimed_at_id_idx" ON "shop_code"("offer_id", "claimed_at", "id");

CREATE UNIQUE INDEX "shop_order_code_id_key" ON "shop_order"("code_id");

CREATE INDEX "shop_order_user_id_offer_id_created_idx" ON "shop_order"("user_id", "offer_id", "created");

CREATE INDEX "shop_order_offer_id_idx" ON "shop_order"("offer_id");

CREATE UNIQUE INDEX "shop_order_user_id_request_key_key" ON "shop_order"("user_id", "request_key");

ALTER TABLE "shop_code" ADD CONSTRAINT "shop_code_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "shop_offer"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "shop_order" ADD CONSTRAINT "shop_order_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "shop_order" ADD CONSTRAINT "shop_order_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "shop_offer"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "shop_order" ADD CONSTRAINT "shop_order_code_id_fkey" FOREIGN KEY ("code_id") REFERENCES "shop_code"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
