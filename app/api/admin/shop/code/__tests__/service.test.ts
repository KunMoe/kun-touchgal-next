import { beforeEach, describe, expect, it, vi } from 'vitest'

const rec = await vi.hoisted(async () =>
  (
    await import('~/server/db/__tests__/recordingTransaction')
  ).recordingTransaction()
)

vi.mock('~/prisma/index', () => rec.module)

import {
  clearShopCodes,
  importShopCodes
} from '~/app/api/admin/shop/code/service'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

// 导入与清理都与审计同一个事务; 码本身绝不进审计。码用一个显眼的值, 断言它不出现在任何审计正文里

const admin = kunTestActor({ uid: 1, role: 4, name: 'root' })
const SECRET = 'SECRET-CODE-7F3A9'

const logged = () =>
  rec.argsOf('admin_log.create') as Array<{
    data: { type: string; user_id: number; actor_name: string; content: string }
  }>

beforeEach(() => {
  rec.reset()
  rec.on('shop_offer.findUnique', { id: 7, title: '月卡' })
})

describe('importShopCodes', () => {
  it('按升序一次 createMany (skipDuplicates), 返回三个数, 审计与写入同一个事务', async () => {
    rec.on('shop_code.createMany', { count: 2 })

    const result = await importShopCodes(
      {
        offerId: 7,
        text: `  zz-9 \r\n${SECRET}\n\nAA-1\n${SECRET}\n`,
        expiresOn: '2026-12-31'
      },
      admin
    )

    expect(result).toEqual({ submitted: 4, inserted: 2, skipped: 2 })
    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'shop_offer.findUnique',
      'shop_code.createMany',
      'admin_log.create'
    ])
    expect(rec.argsOf('shop_offer.findUnique')).toEqual([
      { where: { id: 7 }, select: { id: true, title: true } }
    ])
    // 站点时间 12-31 全天有效: UTC 12-31 15:59:59.999
    const expiresAt = new Date('2026-12-31T15:59:59.999Z')
    expect(rec.argsOf('shop_code.createMany')).toEqual([
      {
        data: [
          { code: 'AA-1', offer_id: 7, expires_at: expiresAt },
          { code: SECRET, offer_id: 7, expires_at: expiresAt },
          { code: 'zz-9', offer_id: 7, expires_at: expiresAt }
        ],
        skipDuplicates: true
      }
    ])
    expect(logged()).toEqual([
      {
        data: {
          type: 'create',
          user_id: 1,
          actor_name: 'root',
          content:
            '管理员 root 向商店商品 (ID: 7, 月卡) 导入了兑换码\n\n提交 4 个, 新增 2 个, 跳过 2 个 (重复或码池里已有), 有效期: 至 2026-12-31'
        }
      }
    ])
    expect(logged()[0].data.content).not.toContain(SECRET)
  })

  it('长期有效: expires_at 为 null, 审计写明', async () => {
    rec.on('shop_code.createMany', { count: 1 })

    await expect(
      importShopCodes({ offerId: 7, text: SECRET, expiresOn: null }, admin)
    ).resolves.toEqual({ submitted: 1, inserted: 1, skipped: 0 })

    expect(rec.argsOf('shop_code.createMany')).toEqual([
      {
        data: [{ code: SECRET, offer_id: 7, expires_at: null }],
        skipDuplicates: true
      }
    ])
    expect(logged()[0].data.content).toContain('有效期: 长期有效')
    expect(logged()[0].data.content).not.toContain(SECRET)
  })

  it('有一行不合格: 返回带行号的文案, 不开事务、不写库', async () => {
    const result = await importShopCodes(
      { offerId: 7, text: `${SECRET}\nAA-1\nBAD CODE\n`, expiresOn: null },
      admin
    )

    expect(result).toBe(
      '第 3 行: 兑换码只能是 1～128 个英文字母、数字或符号, 中间不能有空格'
    )
    expect(rec.attempts).toEqual([])
    expect(rec.outside).toEqual([])
  })

  it('全是空行: 返回解析器的文案, 不写库', async () => {
    await expect(
      importShopCodes({ offerId: 7, text: '\n  \n', expiresOn: null }, admin)
    ).resolves.toBe('没有可导入的兑换码')
    expect(rec.attempts).toEqual([])
  })

  it('商品不存在: 业务错误, 不写码、不写审计, 事务回滚', async () => {
    rec.on('shop_offer.findUnique', null)

    await expect(
      importShopCodes({ offerId: 7, text: SECRET, expiresOn: null }, admin)
    ).resolves.toBe('商品不存在, 请刷新后重试')

    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(rec.labels()).toEqual(['shop_offer.findUnique'])
  })

  it('审计写不进去: 导入一起回滚, 异常原样抛出', async () => {
    rec.on('admin_log.create', () => {
      throw new Error('insert failed')
    })

    await expect(
      importShopCodes({ offerId: 7, text: SECRET, expiresOn: null }, admin)
    ).rejects.toThrow('insert failed')
    expect(rec.attempts[0].rolledBack).toBe(true)
  })
})

describe('clearShopCodes', () => {
  it('scope=expired: 删这个商品未卖出且有效期不晚于现在的码, 审计与删除同一个事务', async () => {
    rec.on('shop_code.deleteMany', { count: 3 })
    const before = Date.now()

    await expect(
      clearShopCodes({ offerId: 7, scope: 'expired' }, admin)
    ).resolves.toEqual({ deleted: 3 })

    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      'shop_offer.findUnique',
      'shop_code.deleteMany',
      'admin_log.create'
    ])
    const [args] = rec.argsOf('shop_code.deleteMany') as Array<{
      where: { expires_at: { lte: Date } }
    }>
    expect(args).toEqual({
      where: {
        offer_id: 7,
        claimed_at: null,
        expires_at: { lte: expect.any(Date) }
      }
    })
    const now = args.where.expires_at.lte.getTime()
    expect(now).toBeGreaterThanOrEqual(before)
    expect(now).toBeLessThanOrEqual(Date.now())
    expect(logged()).toEqual([
      {
        data: {
          type: 'delete',
          user_id: 1,
          actor_name: 'root',
          content:
            '管理员 root 清理了商店商品 (ID: 7, 月卡) 已过期的兑换码\n\n删除 3 个'
        }
      }
    ])
  })

  it('scope=all: 删这个商品全部未卖出的码, 卖出的 (claimed_at 非空) 不碰', async () => {
    rec.on('shop_code.deleteMany', { count: 10 })

    await expect(
      clearShopCodes({ offerId: 7, scope: 'all' }, admin)
    ).resolves.toEqual({ deleted: 10 })

    expect(rec.argsOf('shop_code.deleteMany')).toEqual([
      { where: { offer_id: 7, claimed_at: null } }
    ])
    expect(logged()[0].data.content).toBe(
      '管理员 root 清理了商店商品 (ID: 7, 月卡) 全部未卖出的兑换码\n\n删除 10 个'
    )
  })

  it('商品不存在: 业务错误, 不删、不写审计', async () => {
    rec.on('shop_offer.findUnique', null)

    await expect(
      clearShopCodes({ offerId: 7, scope: 'all' }, admin)
    ).resolves.toBe('商品不存在, 请刷新后重试')
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(rec.labels()).toEqual(['shop_offer.findUnique'])
  })
})
