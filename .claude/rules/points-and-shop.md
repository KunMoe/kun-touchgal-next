---
paths:
  - 'constants/points.ts'
  - 'server/points/**'
  - 'server/content/resource/remove.ts'
  - 'app/api/game/_like.ts'
  - 'app/api/user/moemoepoint/**'
  - 'app/api/user/status/check-in/**'
  - 'app/api/user/setting/username/**'
  - 'app/api/admin/user/update.ts'
  - 'components/kun/top-bar/{PointLedger,UserDropdown}.tsx'
  - 'components/kun/top-bar/pointLedgerFormat.ts'
  - 'components/kun/top-bar/__tests__/user-dropdown-lazy.test.ts'
  - 'posts/notice/{moemoepoint,role,common}.mdx'
  - 'prisma/schema/{point,shop}.prisma'
  - 'constants/shop.ts'
  - 'validations/shop.ts'
  - 'types/api/shop.ts'
  - 'utils/shop/**'
  - 'app/shop/**'
  - 'app/admin/shop/**'
  - 'app/api/shop/**'
  - 'app/api/admin/shop/**'
  - 'components/shop/**'
  - 'components/admin/shop/**'
---

# 萌萌点、收支流水与商店

## 数值与门槛

- 数值只在 `constants/points.ts` 的 `POINT_RULES`。公示（`posts/notice/moemoepoint.mdx`、`role.mdx`、`common.mdx`）是手写的，改数值要同步改这三篇。唯一的例外是商店的价格：运营数据，存在 `shop_offer.price`，由后台维护。
- 门槛判定与拒绝文案用同文件的 `meetsPointGate` / `POINT_GATE_MESSAGE`。发布资源的门槛连同管理员豁免只有 `constants/permission.ts` 的 `canPublishResource`。

## 改余额只经 `server/points/account.ts`

- 写 `user.moemoepoint` 与流水 `point_ledger` 的只有它（`kun/inv-points-01`、`kun/inv-points-02`）。新增一种改余额的写者，就在这里加一个函数，并在 `POINT_LEDGER_REASON_LABEL` 登记一个原因类别（`reason` 列不加 CHECK，读侧用 `pointLedgerReasonLabel`）。
- 每个导出函数只收事务客户端，调用点必须在 `kunTx` 里：余额与流水要一起提交。会话失效留在调用点、提交之后做。
- 扣费与领取是平铺 WHERE 的条件 `updateAndCount`，守卫用门槛、不用价格（商店没有门槛，守卫就是价格）。绑在一起的列（改名的 `name`、签到的 `daily_check_in`、发布 Galgame 的 `daily_image_count`）写在同一条语句里，不要拆开，也不要改成通用的 user 行更新器。
- 余额不设下限，库里不加 CHECK。后台改萌萌点只收差值 `moemoepointDelta`（表单仍填目标值，客户端换算）。
- 改名撞重名走 `kunTx` 的 `violations: { unique }`：事务里撞唯一索引之后整个事务已中止，回调里的 `catch` 接不住。

### 收回发布奖励

- 由 `planResourceRemoval` 的 `refundPublishReward` 表态。前台删除、后台删除、初审拒绝、驳回资源申诉收回；删游戏、隐藏、删号清除不收回。
- 扣分（`revokeCredits`）写在内容行与 game 行都锁好、删除之后。不要在锁内容行之前预先锁作者的 user 行：会与点赞、发布资源互等。

### 流水

- 对每个用户 `moemoepoint = SUM(delta)`。每次改余额，同一个函数在同一个事务里记一行；条件更新落空与差值为 0 的不记，`revokeCredits` 每个作者一行。不记来源对象，也不存改后余额。
- 唯一会删流水行的是取消点赞（`reverseCredit`）：作者最近一行 `like_received` 与这次收回等值、又在 24 小时（`LIKE_OFFSET_WINDOW_MS`）之内，就删掉它、不另记。不要改回每次都记，否则来回点赞能刷满别人的收支明细。查找与删除必须排在余额语句之后。改这个时长要同步公示的「收支明细」一节。
- `carry_over` 只出自 post 迁移 `0032` 的期初结转，应用不写。核对语句在那份迁移的文件头，应返回 0 行。
- 回滚到不写流水的构建、再升级之后，要手工重跑 `0032` 的语句（台账里已有它，不会再执行）。清理旧流水必须先把要删的折成一行结转。
- 真库守护是 `server/points/__tests__/ledger.db.test.ts` 与 `carryOver.db.test.ts`。

### 收支明细

- `GET /api/user/moemoepoint/ledger` 只按会话里的 uid 读本人的行，按 `id` 倒序分页。逐行不显示余额：库里没存，客户端的余额也可能滞后。
- 弹窗外壳在 `components/kun/top-bar/UserDropdown.tsx`，正文 `PointLedger.tsx` 只经 `import()` 加载。不要静态导入：`UserDropdown` 是已登录顶栏要等的懒块，正文进来会推迟头像出现（`user-dropdown-lazy.test.ts` 守护）。菜单展开时预取，取不到不记住这次失败、给一行可重试的错误。

## 商店：购买

- 只卖兑换码，一单一码，不退款。`POST /api/shop/order`（`app/api/shop/order/service.ts` 的 `purchaseShopOffer`）是期望状态契约：请求体带买家在确认弹窗里看到的 `price`（与库里不符就不成交）与幂等键 `requestKey`。
- `(user_id, request_key)` 唯一，同一把键重放只返回原订单（`replayed: true`）、不再扣点。事务返回任何失败都按键回读一次：并发时后到的可能先被判成余额不足或已达限购，而这把键其实已经成交。
- 事务里的先后是 `server/db/locks.ts` 的规则 G，不要调换：`spendOnShopOrder` → 不加锁读商品并核对在售与价格 → 数本周期的订单判限购 → `FOR UPDATE SKIP LOCKED` 认领一枚码 → 写订单。
  - 不要把扣点挪到后面：并发会越过限购。
  - 不要对商品行取任何锁：热门商品的购买会排着队占住连接池。
- 时间绑定 JS 的 `Date`，不写 `now()`；订单的 `created` 与认领时刻取同一个 `now`。每月限购按站点月 `getKunSiteMonthStart` 划，`limit_quantity` 为 0 即不限。
- `claimed_at` 一经写入不清空：订单随买家的账号级联删除，卖出的码不回码池。

### 客户端

- 每个人每个商品一把幂等键，发请求之前写进 `sessionStorage`（`components/shop/purchaseFlow.ts`），只在成功后更换。任何失败都拿同一把键重试，不按 `isKunTransportFailure` 分支。不要把键放回组件的 state：应答丢失之后离开商店页或整页刷新，会换成新键、多成交一单。
- 键可能隔很久才重放：成功页在 `replayed` 时说明这是上一次的码、没有再扣点。不在 `SHOP_MESSAGE` 里的失败，带一句先到「我的物品」核对（`shopView.ts` 的 `getShopFailureHint`）。
- 余额取会话镜像。进商店时用页面下传的 `ShopPageData.balance`，成交后用应答里的 `balance`，不要改成客户端自己减价格：重放时会少算一次。
- 进店那一份经 `applyPointBalanceSnapshot` 落地，时刻的比较不要去掉：浏览器后退拿离开前的页面数据重新挂载，不比就会把刚花掉的点加回来。
- 按钮状态与事实行只经纯函数 `utils/shop/offerAction.ts` / `offerFacts.ts`，它们只管显示，每一条服务端都再判一次。

## 商店：兑换码与 DTO

- 兑换码明文落库，`shop_code.code` 是隐藏列，只有 `app/api/shop/_dto.ts` 的 `shopOrderSelect` 显式读它、只进买家本人的 `ShopOrderView`。码不进商店页的 HTML 与 RSC 载荷，不进审计摘要、日志与错误文案。
- 面向访客的 DTO 只出自 `app/api/shop/_dto.ts`。库存与本人用量各是一条带 `offer_id IN (…)` 的 `groupBy`，不用关系计数；后台的四个码数出自同一条 `groupBy`。

## 商店：后台

价格、限购、上下架由超级管理员维护并写管理审计。下面几条是规则 G 成立的前提，改之前先回去重判：

- 改商品只做非键 UPDATE，「改前」不加锁读；商品表除主键外不设唯一列。
- 商品不删除，不卖了就下架。
- 清理码是一条平铺 WHERE 的 `deleteAndCount`，只删 `claimed_at` 为空的。
- 导入是 `utils/shop/codeLines.ts` 去重排序之后的一条 `createAndCount(rows, { onConflict: 'skip' })`。

另外两条：

- `PUT /api/admin/shop/offer` 是合并契约，只带改了的键；带来的键都与库里相同是空操作，不记审计。
- 只读查询在 `app/api/admin/shop/_offers.ts`，它不写审计、也不导入两个 service：审计按 route 文件的导入闭包对账（见 `admin-audit.md`）。

## 守护与刻意不做

- 真库的并发契约在 `app/api/shop/order/__tests__/service.db.test.ts`，语句形状在同目录与后台的三份 `service.sql.test.ts`。
- 这一版不做：退款、兑换码以外的商品、定时上下架、后台订单查询、购买入口的频率预算（每一单由买家自己的萌萌点付钱）、账号年龄或角色门槛（小号互赞刷点只靠每个商品的限购兜着）。点赞入口也没有频率预算。
