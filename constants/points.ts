// 萌萌点的规则数值只在这里有一份: 服务端的发放、扣费与门槛, 客户端的预检与提示都从这里取。
// 例外是商店的商品价格: 那是超级管理员在 /admin/shop 维护的运营数据, 存在 shop_offer 表里。
// 写 user.moemoepoint 与流水 point_ledger 的只有 server/points/account.ts。公示
// (posts/notice/moemoepoint.mdx、role.mdx、common.mdx) 是手写的, 改这里的数值要同步改那三篇
export const POINT_RULES = {
  // 资源被删除 (作者删、后台删、初审拒绝、申诉驳回) 时收回; 删游戏、隐藏不收回
  resourcePublish: { credit: 3 },
  galgamePublish: { credit: 3 },
  // 评论、评价、资源被点赞; 取消点赞时收回 (余额可以因此为负)
  likeReceived: { credit: 1 },
  // 每日签到在 [min, max] 里按正态分布取整
  checkIn: { min: 2, max: 7 },
  // 门槛一律是「不少于 minBalance」, 与价格分开写: 私聊要有 20 才能开, 只扣 10
  rename: { cost: 30, minBalance: 30 },
  conversation: { cost: 10, minBalance: 20 },
  publishResource: { minBalance: 20 }
} as const

export type PointGate = 'publishResource' | 'conversation' | 'rename'

export const meetsPointGate = (
  gate: PointGate,
  account: { moemoepoint: number }
): boolean => account.moemoepoint >= POINT_RULES[gate].minBalance

// 门槛没过时的提示。角色豁免不在这里: 发布资源的豁免见 constants/permission.ts 的
// canPublishResource, 私聊的豁免与免费由入口按 message.skipPointsGate 判
export const POINT_GATE_MESSAGE: Record<PointGate, string> = {
  publishResource: `仅限萌萌点不少于 ${POINT_RULES.publishResource.minBalance} 的用户才可以发布资源`,
  conversation: `萌萌点不足，发起私聊需要至少 ${POINT_RULES.conversation.minBalance} 萌萌点`,
  rename: `更改用户名最少需要 ${POINT_RULES.rename.minBalance} 萌萌点, 您的萌萌点不足`
}

// 流水 (point_ledger.reason) 的原因类别与它在收支明细里的名字。每一种对应
// server/points/account.ts 的一个写者; carry_over 只由迁移 0032 的期初结转写。
// 加一种原因先在这里登记, 库里不加 CHECK
export const POINT_LEDGER_REASON_LABEL = {
  check_in: '每日签到',
  galgame_publish: '发布 Galgame',
  resource_publish: '发布资源',
  resource_publish_revoked: '资源被删除, 收回奖励',
  like_received: '被点赞',
  like_revoked: '被取消点赞',
  rename: '更改用户名',
  conversation: '发起私聊',
  admin_adjust: '管理员调整',
  shop_purchase: '商店购买',
  carry_over: '期初结转'
} as const

export type PointLedgerReason = keyof typeof POINT_LEDGER_REASON_LABEL

// 取消点赞时, 作者在这段时间内记过「被点赞」的, 抵消最近的那一行 (删掉它), 不再另记一行
// 「被取消点赞」: 否则反复点赞、取消能往别人的收支明细里无限加行。超出这段时间的照常记一行。
// 公示 posts/notice/moemoepoint.mdx 的「收支明细」写着这个时长, 改它要同步
export const LIKE_OFFSET_WINDOW_MS = 24 * 60 * 60 * 1000

// 库里读出来的 reason 是 string: 新构建写的原因旧页面不认识时显示「其他」。用 Object.hasOwn,
// 'constructor' 这类原型上的键不算
export const pointLedgerReasonLabel = (reason: string): string =>
  Object.hasOwn(POINT_LEDGER_REASON_LABEL, reason)
    ? POINT_LEDGER_REASON_LABEL[reason as PointLedgerReason]
    : '其他'
