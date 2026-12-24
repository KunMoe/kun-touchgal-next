import { randomUUID } from 'crypto'
import pg from 'pg'
import { kunIntArray, kunSql, kunTables } from '~/prisma/builder'
import { kunCount } from '~/server/db/rows'
import { dbContractUrl } from '~/server/db/__tests__/dbContract'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import type { openDbContract } from '~/server/db/__tests__/dbContract'
import type { ShopPurchaseResult } from '~/types/api/shop'

// 商店的真库用例共用的现场 (app/api/shop/order/__tests__/service.db.test.ts、
// app/api/admin/shop/__tests__/concurrency.db.test.ts): 建号 (带期初流水)、建商品与码、
// 原生连接上的锁闸门、收尾。运行方式见 server/db/__tests__/dbContract.ts

type ContractDb = Awaited<ReturnType<typeof openDbContract>>

export const isShopOrder = (
  result: ShopPurchaseResult | string
): result is ShopPurchaseResult => typeof result !== 'string'

// prisma 由 openDbContract 在 beforeAll 里才拿到, 所以收一个取值函数: describe 里就能解构出
// 这些 helper
export const createShopDbHarness = (db: () => ContractDb) => {
  let userIds: number[] = []
  let offerIds: number[] = []
  const clients: pg.Client[] = []

  const connect = async () => {
    const client = new pg.Client({ connectionString: dbContractUrl })
    await client.connect()
    clients.push(client)
    return client
  }

  // 期初余额以一行流水记下 (同迁移 0032 的期初结转), 之后 moemoepoint = SUM(delta) 可以核对
  const newUser = async (moemoepoint: number, role = 1) => {
    const user = await db()
      .orm.public.user.select('id')
      .create({
        name: randomUUID().slice(0, 17),
        email: `${randomUUID()}@example.com`,
        password: 'hash',
        moemoepoint,
        role
      })
    userIds.push(user.id)
    await db().orm.public.point_ledger.create({
      user_id: user.id,
      delta: moemoepoint,
      reason: 'carry_over'
    })
    return user.id
  }

  // 超级管理员: 管理审计的插入对操作者的 user 行有外键, 所以要一个真的 user 行
  const newAdmin = async () => {
    const uid = await newUser(0, 4)
    const { name } = await db()
      .orm.public.user.where({ id: uid })
      .select('name')
      .firstOrThrow()
    return kunTestActor({ uid, role: 4, name })
  }

  const newOffer = async (
    data: {
      price?: number
      limit_quantity?: number
      limit_period?: string
      on_sale?: boolean
    } = {}
  ) => {
    const offer = await db().orm.public.shop_offer.create({
      title: '兑换码',
      price: 10,
      on_sale: true,
      ...data
    })
    offerIds.push(offer.id)
    return offer.id
  }

  // 按给出的先后导入, id 随之递增; 返回 id
  const addCodes = async (
    offerId: number,
    codes: Array<{ expires_at?: Date | null; claimed_at?: Date | null }>
  ) => {
    const ids: number[] = []
    for (const code of codes) {
      const row = await db()
        .orm.public.shop_code.select('id')
        .create({ offer_id: offerId, code: randomUUID(), ...code })
      ids.push(row.id)
    }
    return ids
  }

  const balanceOf = async (id: number) =>
    (
      await db()
        .orm.public.user.where({ id })
        .select('moemoepoint')
        .firstOrThrow()
    ).moemoepoint

  const shopDebitsOf = (id: number) =>
    kunCount(
      db().orm.public.point_ledger.where({
        user_id: id,
        reason: 'shop_purchase'
      })
    )

  const ordersOf = (offerId: number) =>
    db()
      .orm.public.shop_order.where({ offer_id: offerId })
      .select('id', 'user_id', 'code_id', 'price')
      .orderBy((order) => order.id.asc())
      .all()

  const claimedCodes = (offerId: number) =>
    db()
      .orm.public.shop_code.where({ offer_id: offerId })
      .where((code) => code.claimed_at.isNotNull())
      .select('id')
      .orderBy((code) => code.id.asc())
      .all()

  // 等到恰有 expected 个会话排在锁上。观察用的连接不开事务: pg_stat_activity 在同一个事务
  // 里读到的是第一次读取时的快照
  const waitForLockWaiters = async (observer: pg.Client, expected: number) => {
    for (let i = 0; ; i++) {
      const { rows } = await observer.query<{
        pid: number
        wait_event_type: string | null
        query: string
      }>(
        `SELECT pid, wait_event_type, left(query, 80) AS query
         FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid()`
      )
      const waiting = rows.filter((row) => row.wait_event_type === 'Lock')
      if (waiting.length === expected) {
        return
      }
      // 上限要低于用例的超时, 否则先到的是超时, 这条带现场的错误出不来
      if (i > 150) {
        throw new Error(
          `等了 3 秒只有 ${waiting.length}/${expected} 个会话排在锁上: ${JSON.stringify(rows)}`
        )
      }
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  // 锁闸门: holder 先在一条原生连接的事务里执行 lockSql 占住一行, fire 发出的请求里应有
  // waiters 个排到锁上 (其余的不碰这把锁、自己先结束), 都就位之后 beforeRelease 再放行
  const raceBehindLock = async <T>(
    lockSql: string,
    lockParams: unknown[],
    waiters: number,
    fire: () => Promise<T>[],
    beforeRelease: (
      pending: Promise<T>[],
      observer: pg.Client
    ) => Promise<unknown> = async () => {}
  ) => {
    const [holder, observer] = [await connect(), await connect()]
    await holder.query('BEGIN')
    await holder.query(lockSql, lockParams)

    const pending = fire()
    const settled = Promise.allSettled(pending)
    try {
      await waitForLockWaiters(observer, waiters)
      await beforeRelease(pending, observer)
    } finally {
      await holder.query('COMMIT')
      await settled
    }
    return Promise.all(pending)
  }

  // 每个还在的用户: 余额 = 流水之和 (建号时写了期初那一行)。返回对不上的
  const ledgerMismatches = () =>
    db().query(
      kunSql`
        SELECT u.id, u.moemoepoint, COALESCE(SUM(l.delta), 0)::int AS total
        FROM "user" u
        LEFT JOIN point_ledger l ON l.user_id = u.id
        WHERE u.id = ANY(${kunIntArray(userIds)})
        GROUP BY u.id
        HAVING u.moemoepoint <> COALESCE(SUM(l.delta), 0)
      `
        .returnsRow({
          id: kunTables.user.columns.id,
          moemoepoint: kunTables.user.columns.moemoepoint,
          total: 'pg/int4@1'
        })
        .build()
    )

  const cleanup = async () => {
    // 先收连接: 失败的用例可能还握着行锁, 不收的话下面的删除会一直等
    await Promise.all(clients.splice(0).map((client) => client.end()))
    // 审计对 user 是 SET NULL, 不随之删掉, 先按操作者删; 订单与流水随 user 级联;
    // 之后商品连同码池一起删 (码对商品是 CASCADE)
    await db()
      .orm.public.admin_log.where((log) => log.user_id.in(userIds))
      .deleteAndCount()
    await db()
      .orm.public.user.where((user) => user.id.in(userIds))
      .deleteAndCount()
    await db()
      .orm.public.shop_offer.where((offer) => offer.id.in(offerIds))
      .deleteAndCount()
    userIds = []
    offerIds = []
  }

  return {
    connect,
    newUser,
    newAdmin,
    newOffer,
    addCodes,
    balanceOf,
    shopDebitsOf,
    ordersOf,
    claimedCodes,
    waitForLockWaiters,
    raceBehindLock,
    ledgerMismatches,
    cleanup
  }
}

export type ShopDbHarness = ReturnType<typeof createShopDbHarness>

export const LOCK_USER = 'SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE'

// 商品行上的 FOR UPDATE 挡住的是订单 INSERT 的外键检查 (KEY SHARE): 购买在认领到码之后、
// 写订单时停住, 码行锁着、还没提交。生产上没有人对商品行取 FU (LOCK_PROTOCOL 规则 G),
// 这里只用它当闸门, 模拟「认领之后还没提交」的在途购买
export const LOCK_OFFER = 'SELECT 1 FROM shop_offer WHERE id = $1 FOR UPDATE'
