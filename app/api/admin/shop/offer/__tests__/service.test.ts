import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

vi.mock('~/prisma/index', () => rec.module)

import {
  createShopOffer,
  updateShopOffer
} from '~/app/api/admin/shop/offer/service'
import { adminShopOfferSelect } from '~/app/api/admin/shop/_offers'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

// 商品的新建与修改都与审计同一个事务。修改是合并契约: 只写请求带来的键, 审计只列与改前不同的
// 字段; 商品行只做非键 UPDATE, 不加锁读 (购买的外键检查对它取 KEY SHARE, 不能被挡)

const admin = kunTestActor({ uid: 1, role: 4, name: 'root' })

const created = new Date('2026-12-01T00:00:00.000Z')
const updated = new Date('2026-12-02T00:00:00.000Z')

const row = {
  id: 5,
  title: '月卡',
  description: '一个月的会员',
  price: 300,
  limit_quantity: 1,
  limit_period: 'month',
  on_sale: false,
  created,
  updated
}

const view = {
  id: 5,
  title: '月卡',
  description: '一个月的会员',
  price: 300,
  limitQuantity: 1,
  limitPeriod: 'month',
  onSale: false,
  created: created.toISOString(),
  updated: updated.toISOString()
}

const logged = () =>
  rec.argsOf('admin_log.create') as Array<{
    data: { type: string; user_id: number; actor_name: string; content: string }
  }>

beforeEach(() => {
  rec.reset()
})

describe('createShopOffer', () => {
  const input = {
    title: '月卡',
    description: '一个月的会员',
    price: 300,
    limitQuantity: 1,
    limitPeriod: 'month' as const,
    onSale: false
  }

  it('建商品与审计同一个事务, 返回映射后的商品 (码数为 0)', async () => {
    rec.on('shop_offer.create', row)

    const result = await createShopOffer(input, admin)

    expect(result).toEqual({
      ...view,
      codes: { total: 0, claimed: 0, available: 0, expired: 0 }
    })
    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual(['shop_offer.create', 'admin_log.create'])
    expect(rec.argsOf('shop_offer.create')).toEqual([
      {
        data: {
          title: '月卡',
          description: '一个月的会员',
          price: 300,
          limit_quantity: 1,
          limit_period: 'month',
          on_sale: false
        },
        select: adminShopOfferSelect
      }
    ])
    expect(logged()).toEqual([
      {
        data: {
          type: 'create',
          user_id: 1,
          actor_name: 'root',
          content: `管理员 root 创建了商店商品 (ID: 5)\n\n${JSON.stringify({
            title: '月卡',
            description: '一个月的会员',
            price: 300,
            limitQuantity: 1,
            limitPeriod: 'month',
            onSale: false
          })}`
        }
      }
    ])
  })

  it('审计写不进去: 商品也不建 (事务回滚, 异常原样抛出)', async () => {
    rec.on('shop_offer.create', row)
    rec.on('admin_log.create', () => {
      throw new Error('insert failed')
    })

    await expect(createShopOffer(input, admin)).rejects.toThrow('insert failed')
    expect(rec.attempts[0].rolledBack).toBe(true)
  })
})

describe('updateShopOffer', () => {
  // 改后的那一行与它的码数 (读回)
  const after = { ...row, price: 500, on_sale: true, updated: created }

  beforeEach(() => {
    rec.on('shop_offer.findUnique', row)
    rec.on('shop_code.groupBy', [
      {
        offer_id: 5,
        expires_at: null,
        _count: { _all: 4, claimed_at: 1 }
      }
    ])
  })

  it('只写请求带来的键, 审计只列改了的字段 (改前 → 改后), 与写入同一个事务', async () => {
    let reads = 0
    rec.on('shop_offer.findUnique', () => (reads++ === 0 ? row : after))

    const result = await updateShopOffer(
      // title 与改前相同: 照写, 但不进审计
      { id: 5, title: '月卡', price: 500, onSale: true },
      admin
    )

    expect(result).toEqual({
      ...view,
      price: 500,
      onSale: true,
      updated: created.toISOString(),
      codes: { total: 4, claimed: 1, available: 3, expired: 0 }
    })
    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'shop_offer.findUnique',
      'shop_offer.update',
      'admin_log.create',
      'shop_offer.findUnique',
      'shop_code.groupBy'
    ])
    // 改前的读取不加锁: 是普通的 findUnique, 事务里没有任何原生 SQL (取锁语句)
    expect(rec.argsOf('shop_offer.findUnique')[0]).toEqual({
      where: { id: 5 },
      select: adminShopOfferSelect
    })
    expect(rec.labels().some((label) => label.startsWith('$'))).toBe(false)
    // 没带的键是 undefined (Prisma 不写); 逐键断言, 防止 toEqual 把 undefined 当缺省放过
    const [update] = rec.argsOf('shop_offer.update') as Array<{
      where: unknown
      data: Record<string, unknown>
      select: unknown
    }>
    expect(update.where).toEqual({ id: 5 })
    expect(update.select).toEqual({ id: true })
    expect(
      Object.fromEntries(
        Object.entries(update.data).filter(([, value]) => value !== undefined)
      )
    ).toEqual({ title: '月卡', price: 500, on_sale: true })
    expect(Object.keys(update.data).sort()).toEqual(
      [
        'description',
        'limit_period',
        'limit_quantity',
        'on_sale',
        'price',
        'title'
      ].sort()
    )
    expect(logged()).toEqual([
      {
        data: {
          type: 'update',
          user_id: 1,
          actor_name: 'root',
          content:
            '管理员 root 修改了商店商品 (ID: 5, 月卡)\n\nprice: 300 → 500\nonSale: false → true'
        }
      }
    ])
  })

  it('字符串字段的改前改后带引号, 看得出首尾与空串', async () => {
    await updateShopOffer(
      { id: 5, description: '', limitPeriod: 'lifetime' },
      admin
    )

    expect(logged()[0].data.content).toBe(
      '管理员 root 修改了商店商品 (ID: 5, 月卡)\n\ndescription: "一个月的会员" → ""\nlimitPeriod: "month" → "lifetime"'
    )
  })

  it('带来的键全都与改前相同: 空操作, 不写、不记审计, 返回最新状态', async () => {
    const result = await updateShopOffer(
      { id: 5, price: 300, onSale: false },
      admin
    )

    expect(result).toEqual({
      ...view,
      codes: { total: 4, claimed: 1, available: 3, expired: 0 }
    })
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'shop_offer.findUnique',
      'shop_offer.findUnique',
      'shop_code.groupBy'
    ])
  })

  it('商品不存在: 业务错误, 不写、不记审计', async () => {
    rec.on('shop_offer.findUnique', null)

    await expect(updateShopOffer({ id: 9, price: 1 }, admin)).resolves.toBe(
      '商品不存在, 请刷新后重试'
    )
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(rec.labels()).toEqual(['shop_offer.findUnique'])
  })

  it('审计写不进去: 修改一起回滚, 异常原样抛出', async () => {
    rec.on('admin_log.create', () => {
      throw new Error('insert failed')
    })

    await expect(updateShopOffer({ id: 5, price: 1 }, admin)).rejects.toThrow(
      'insert failed'
    )
    expect(rec.attempts[0].rolledBack).toBe(true)
  })
})
