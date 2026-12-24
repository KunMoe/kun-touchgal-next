import { LIKE_OFFSET_WINDOW_MS, POINT_RULES } from '~/constants/points'
import { assertInteractiveTx } from '~/server/db/locks'
import { kunExisting } from '~/server/db/rows'
import { randomNormalInt } from '~/utils/random'
import type { PointLedgerReason } from '~/constants/points'
import type { KunCreate } from '~/prisma/builder'
import type { KunTx } from '~/prisma/index'

// user.moemoepoint 与流水 point_ledger 的唯一写者 (lint kun/inv-points-01、kun/inv-points-02
// 执法), 数值取自 constants/points.ts (商店的价格例外: 它是后台维护的运营数据, 由调用方传入)。
// 每个函数先发一条固定形状的余额语句, 余额真的变了就紧接着在同一个事务里写一行流水 (唯一的
// 例外是取消点赞: 能抵消近期那行「被点赞」时改为删掉它, 见 reverseCredit):
// - 改余额与记流水是两条语句, 必须发在事务客户端上 (assertInteractiveTx): 顶层 prisma 是
//   自动提交, 余额改了而流水没写上时 moemoepoint = SUM(delta) 就对不上了
// - 有守卫的扣费与领取是条件 updateAndCount, 守卫与写入在同一条 UPDATE 的平铺 WHERE 里 (CAS):
//   READ COMMITTED 下后到者在行锁上等待, 拿锁后重新求值 WHERE。这靠编译出来的 SQL 形状,
//   若改发 WHERE id IN (SELECT ...) 子查询, 重新求值不覆盖子查询 (另一个 RTE, 仍用语句起始
//   快照), 守卫会静默失效。所以守卫只放标量列 (关系过滤同样编译成子查询)。形状由
//   __tests__/account.sql.test.ts 与各调用点的 __tests__/*.sql.test.ts 守护, 重新求值由签到的
//   route.db.test.ts 在真库上守护。返回 0 时余额没动, 不写流水
// - 与扣费、领取绑在一起的列 (改名的 name、签到的 daily_check_in、发布 Galgame 的
//   daily_image_count) 写在同一条语句里: 拆开后改名撞唯一索引会白扣, 签到会重复领
// - 余额不设下限, 库里也不加 CHECK: 取消点赞、收回奖励与后台调分都是无守卫的负向写入
// - 流水只记原因类别 (constants/points.ts 的 POINT_LEDGER_REASON_LABEL), 不记来源对象, 也不存
//   写后余额 (要它就得把 CAS 换成带 RETURNING 的 updateAll, 动到上面受守护的形状)
// 提交之后的会话失效留在调用点
type PointDb = KunTx

// 期初结转只由迁移 0032 写
type WritableLedgerReason = Exclude<PointLedgerReason, 'carry_over'>

interface LedgerEntry {
  uid: number
  delta: number
  reason: WritableLedgerReason
}

// 差值为 0 的不记: 余额没变
const journal = async (db: PointDb, entries: readonly LedgerEntry[]) => {
  const data = entries
    .filter((entry) => entry.delta !== 0)
    .map((entry): KunCreate<'point_ledger'> => ({
      user_id: entry.uid,
      delta: entry.delta,
      reason: entry.reason
    }))
  if (data.length > 0) {
    await db.orm.public.point_ledger.createAndCount(data)
  }
}

export type PointCreditReason = 'resource_publish' | 'like_received'

const CREDIT = {
  resource_publish: POINT_RULES.resourcePublish.credit,
  like_received: POINT_RULES.likeReceived.credit
} as const satisfies Record<PointCreditReason, number>

// 收回某一种奖励时流水记的原因
const REVOKED = {
  resource_publish: 'resource_publish_revoked',
  like_received: 'like_revoked'
} as const satisfies Record<PointCreditReason, WritableLedgerReason>

// 无守卫的加分: 发布资源、被点赞
export const creditPoints = async (
  db: PointDb,
  uid: number,
  reason: PointCreditReason
) => {
  assertInteractiveTx(db)
  kunExisting(
    await db.orm.public.user
      .where({ id: uid })
      .select('id')
      .updateFirst((user, { fns }) => ({
        moemoepoint: fns.add(user.moemoepoint, CREDIT[reason])
      }))
  )
  await journal(db, [{ uid, delta: CREDIT[reason], reason }])
}

// 抵消最近的一行同类发放: 在时间窗内就删掉它并返回 true。删掉一行 +N 与补记一行 -N 对
// moemoepoint = SUM(delta) 是一回事, 所以 delta 也在条件里 (奖励数值改过之后, 旧数值的行不能拿来
// 抵)。流水不记来源对象, 认不出是哪一次点赞; 窗内的这些行除了时间没有区别, 抵哪一行合计都一样,
// 取最近的: 反复切换时抵掉的就是刚写的那一行。
// 必须排在余额语句之后: 那条 UPDATE 拿着作者的 user 行锁, 同一个作者的发放与收回在它上面排队,
// 两个并发的取消不会选中同一行。时间窗在读出来之后比, 不写进 WHERE: created 没有索引, 窗内一行
// 都没有时会把这个人的流水从头扫到尾
const offsetRecentCredit = async (
  db: PointDb,
  uid: number,
  reason: 'like_received'
): Promise<boolean> => {
  const latest = await db.orm.public.point_ledger
    .where({ user_id: uid, reason, delta: CREDIT[reason] })
    .select('id', 'created')
    .orderBy((entry) => entry.id.desc())
    .first()
  if (
    !latest ||
    latest.created.getTime() <= Date.now() - LIKE_OFFSET_WINDOW_MS
  ) {
    return false
  }
  // 行不在了就抛错、整个事务回滚: 不能当成抵消过
  kunExisting(
    await db.orm.public.point_ledger
      .where({ id: latest.id })
      .select('id')
      .deleteFirst()
  )
  return true
}

// 取消点赞: 收回被赞奖励, 余额可以因此为负。近期那行「被点赞」还在就抵消它, 否则记一行
// 「被取消点赞」: 每次都记的话, 一个人反复点赞、取消就能刷满作者的收支明细
export const reverseCredit = async (
  db: PointDb,
  uid: number,
  reason: 'like_received'
) => {
  assertInteractiveTx(db)
  kunExisting(
    await db.orm.public.user
      .where({ id: uid })
      .select('id')
      .updateFirst((user, { fns }) => ({
        moemoepoint: fns.add(user.moemoepoint, -CREDIT[reason])
      }))
  )
  if (await offsetRecentCredit(db, uid, reason)) {
    return
  }
  await journal(db, [{ uid, delta: -CREDIT[reason], reason: REVOKED[reason] }])
}

// 发布 Galgame: 奖励与封面占用的当日图片计数在同一条 UPDATE 里
export const creditGalgamePublish = async (db: PointDb, uid: number) => {
  assertInteractiveTx(db)
  kunExisting(
    await db.orm.public.user
      .where({ id: uid })
      .select('id')
      .updateFirst((user, { fns }) => ({
        daily_image_count: fns.add(user.daily_image_count, 1),
        moemoepoint: fns.add(
          user.moemoepoint,
          POINT_RULES.galgamePublish.credit
        )
      }))
  )
  await journal(db, [
    {
      uid,
      delta: POINT_RULES.galgamePublish.credit,
      reason: 'galgame_publish'
    }
  ])
}

// 每日签到: 签到标记只收敛在 daily_check_in 一列, 条件更新即 CAS, 无需通告锁或重试。
// 用户不存在时命中 0 行, 与今天已签到同样不加分
export const claimCheckIn = async (db: PointDb, uid: number) => {
  assertInteractiveTx(db)
  const amount = randomNormalInt(
    POINT_RULES.checkIn.min,
    POINT_RULES.checkIn.max
  )
  const count = await db.orm.public.user
    .where({ id: uid, daily_check_in: 0 })
    .updateAndCount((user, { fns }) => ({
      moemoepoint: fns.add(user.moemoepoint, amount),
      daily_check_in: 1
    }))
  const claimed = count > 0
  if (claimed) {
    await journal(db, [{ uid, delta: amount, reason: 'check_in' }])
  }
  return { claimed, amount }
}

// 改名扣费: 余额守卫与 name 守卫都在 WHERE 里, 改名与扣费是同一条语句。name 守卫是资金侧
// 兜底: 鉴权缓存陈旧时同一个新名字的重试 (或并发双提交) 不会被扣第二次, 代价是此时命中
// 0 行、被当成余额不足, 而用户确实已被扣过一次。返回 false 即没有扣费也没有改名
export const spendOnRename = async (
  db: PointDb,
  uid: number,
  name: string
): Promise<boolean> => {
  assertInteractiveTx(db)
  const count = await db.orm.public.user
    .where({ id: uid })
    .where((user) => user.moemoepoint.gte(POINT_RULES.rename.minBalance))
    .where((user) => user.name.neq(name))
    .updateAndCount((user, { fns }) => ({
      name,
      moemoepoint: fns.add(user.moemoepoint, -POINT_RULES.rename.cost)
    }))
  if (count > 0) {
    await journal(db, [
      { uid, delta: -POINT_RULES.rename.cost, reason: 'rename' }
    ])
  }
  return count > 0
}

// 发起私聊的扣费。守卫用门槛而不是价格: 保留「要有 20 才能开一个, 付 10」的语义
export const spendOnConversation = async (
  db: PointDb,
  uid: number
): Promise<boolean> => {
  assertInteractiveTx(db)
  const count = await db.orm.public.user
    .where({ id: uid })
    .where((user) => user.moemoepoint.gte(POINT_RULES.conversation.minBalance))
    .updateAndCount((user, { fns }) => ({
      moemoepoint: fns.subtract(user.moemoepoint, POINT_RULES.conversation.cost)
    }))
  if (count > 0) {
    await journal(db, [
      { uid, delta: -POINT_RULES.conversation.cost, reason: 'conversation' }
    ])
  }
  return count > 0
}

// 商店购买的扣费: 余额够付 price 才扣, 守卫就是价格本身。price 是买家确认的价格: 调用方在
// 同一个事务里随后与商品行核对, 不符即回滚 (app/api/shop/order/service.ts); 这里只再挡一道
// 「不是正整数」: 0 会白记一行, 负数等于加分。返回 false 即余额不足、没有扣。
// 它是购买事务的第一条语句: 拿到买家自己 user 行的锁, 同一个人的并发购买在这里排队
// (server/db/locks.ts 的 LOCK_PROTOCOL 规则 G)
export const spendOnShopOrder = async (
  db: PointDb,
  uid: number,
  price: number
): Promise<boolean> => {
  assertInteractiveTx(db)
  if (!Number.isSafeInteger(price) || price <= 0) {
    throw new Error(`[points] 商店扣费的价格必须是正整数, 收到 ${price}`)
  }
  const count = await db.orm.public.user
    .where({ id: uid })
    .where((user) => user.moemoepoint.gte(price))
    .updateAndCount((user, { fns }) => ({
      moemoepoint: fns.subtract(user.moemoepoint, price)
    }))
  if (count > 0) {
    await journal(db, [{ uid, delta: -price, reason: 'shop_purchase' }])
  }
  return count > 0
}

// 后台调分按差值写入: 打开表单之后发生的签到、被赞、消费都保留。不设下限 (所有者
// 2026-11-25 裁定)。返回写后的余额; 用户不存在时抛错
export const adjustPoints = async (
  db: PointDb,
  uid: number,
  delta: number
): Promise<number> => {
  assertInteractiveTx(db)
  const { moemoepoint } = kunExisting(
    await db.orm.public.user
      .where({ id: uid })
      .select('moemoepoint')
      .updateFirst((user, { fns }) => ({
        moemoepoint: fns.add(user.moemoepoint, delta)
      }))
  )
  await journal(db, [{ uid, delta, reason: 'admin_adjust' }])
  return moemoepoint
}

export type PointRevokeReason = 'resource_publish'

// 收回奖励: ownerIds 每个元素收回一份 (同一作者删了几个资源就出现几次), 按作者升序写。
// user 行排在内容行与 game 行之后 (LOCK_PROTOCOL 规则 U): 调用方要在这两层都锁好、删除之后
// 再调, 与点赞 (资源行经外键 → 作者 user 行)、发布资源 (game 行 → user 行: 公开的经计数
// 触发器, 被拦截 / 待初审的经 resource_update_time 的写) 同向。若先锁 user 行, 两者在真库上
// 都会与删除互等 (docs/tasks/t30)。
// 审核裁决对资源只取 user 行的 FOR KEY SHARE, 与这里的写不冲突。返回被收回的作者 (升序去重)。
// 流水在全部余额语句之后一次写入, 一个作者一行 (收回几份就是几份的合计)
export const revokeCredits = async (
  tx: PointDb,
  reason: PointRevokeReason,
  ownerIds: readonly number[]
): Promise<number[]> => {
  assertInteractiveTx(tx)
  const units = new Map<number, number>()
  for (const uid of ownerIds) {
    units.set(uid, (units.get(uid) ?? 0) + 1)
  }
  const uids = [...units.keys()].sort((a, b) => a - b)
  for (const uid of uids) {
    kunExisting(
      await tx.orm.public.user
        .where({ id: uid })
        .select('id')
        .updateFirst((user, { fns }) => ({
          moemoepoint: fns.add(
            user.moemoepoint,
            -CREDIT[reason] * (units.get(uid) ?? 0)
          )
        }))
    )
  }
  await journal(
    tx,
    uids.map((uid) => ({
      uid,
      delta: -CREDIT[reason] * (units.get(uid) ?? 0),
      reason: REVOKED[reason]
    }))
  )
  return uids
}
