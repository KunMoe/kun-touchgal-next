import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  dataStatements,
  expectSameClientTransaction
} from '~/prisma/__tests__/support/sqlShape'
import type { RecordedStatement } from '~/prisma/__tests__/support/sqlRecorder'

// 后台改商品与商品列表依赖的编译器输出, 不连库。
// - 改商品只发一条非键 UPDATE (库取 FOR NO KEY UPDATE), 事务里没有任何显式取锁的语句: 下单写订单时
//   外键检查对商品行取 KEY SHARE, 与它相容, 购买永远不必等后台 (LOCK_PROTOCOL 规则 G)。
//   UPDATE 的 SET 只有请求带来的列 (加上 @updatedAt), 不碰主键。
// - 列表的码数是一条聚合: WHERE offer_id IN (列出的 id) GROUP BY offer_id, expires_at, 没有连接;
//   聚合别名经 Prisma 解回 _count._all / _count.claimed_at

const recorder = await vi.hoisted(async () =>
  (await import('~/prisma/__tests__/support/sqlRecorder')).createSqlRecorder()
)

vi.mock('~/prisma/index', () => recorder.module)

import { listAdminShopOffers } from '~/app/api/admin/shop/_offers'
import { updateShopOffer } from '~/app/api/admin/shop/offer/service'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'

const admin = kunTestActor({ uid: 1, role: 4, name: 'root' })

const NOW = new Date('2026-12-12T00:00:00.000Z')
const created = new Date('2026-12-01T00:00:00.000Z')

const offerRow = (id: number) => ({
  id,
  title: `商品 ${id}`,
  description: '',
  price: 100,
  limit_quantity: 0,
  limit_period: 'lifetime',
  on_sale: false,
  created,
  updated: created
})

const collapse = (sql: string) => sql.replace(/\s+/g, ' ').trim()

const LOCKING = /\bFOR (UPDATE|NO KEY UPDATE|SHARE|KEY SHARE)\b/i

const SELECT_OFFER = /^SELECT .* FROM "public"\."shop_offer"/
const GROUP_CODES = /^SELECT .* FROM "public"\."shop_code" .*GROUP BY/

beforeEach(() => {
  recorder.reset()
})

describe('updateShopOffer 发出的 SQL', () => {
  it('一条非键 UPDATE, SET 只有带来的列; 事务里没有取锁语句', async () => {
    // 改前的读取与写后的读回各一次
    recorder.reply(
      SELECT_OFFER,
      { rows: [offerRow(5)] },
      { rows: [offerRow(5)] }
    )
    recorder.reply(/^UPDATE "public"\."shop_offer"/, { rows: [{ id: 5 }] })

    await updateShopOffer({ id: 5, price: 300, onSale: true }, admin)

    const statements = recorder.take()
    const body = expectSameClientTransaction(statements, [
      SELECT_OFFER,
      /^UPDATE "public"\."shop_offer"/,
      /^INSERT INTO "public"\."admin_log"/,
      SELECT_OFFER
    ])
    expect(
      body
        .filter(({ sql }) => LOCKING.test(collapse(sql)))
        .map(({ sql }) => sql)
    ).toEqual([])

    const updates = statements.filter(({ sql }) =>
      /^UPDATE "public"\."shop_offer"/.test(collapse(sql))
    )
    expect(updates).toHaveLength(1)
    const sql = collapse(updates[0].sql)
    const set = sql.slice(sql.indexOf(' SET ') + 5, sql.indexOf(' WHERE '))
    expect(
      set
        .split(', ')
        .map((assignment) => /^"([^"]+)" = \$\d+$/.exec(assignment)?.[1])
        .sort()
    ).toEqual(['on_sale', 'price', 'updated'])
    expect(sql).toMatch(
      / WHERE \("public"\."shop_offer"\."id" = \$\d+ AND 1=1\)/
    )
  })
})

describe('listAdminShopOffers 发出的 SQL', () => {
  it('码数是一条限定在列出的 id 上的分组聚合, 没有连接; 别名解回各项计数', async () => {
    recorder.reply(SELECT_OFFER, { rows: [offerRow(9), offerRow(4)] })
    recorder.reply(GROUP_CODES, {
      rows: [
        {
          _count$claimed_at: 1,
          _count$_all: 5,
          offer_id: 9,
          expires_at: null
        },
        {
          _count$claimed_at: 0,
          _count$_all: 2,
          offer_id: 9,
          expires_at: new Date(NOW.getTime() - 1)
        }
      ]
    })

    const offers = await listAdminShopOffers(undefined, NOW)

    expect(offers.map(({ id, codes }) => ({ id, codes }))).toEqual([
      { id: 9, codes: { total: 7, claimed: 1, available: 4, expired: 2 } },
      { id: 4, codes: { total: 0, claimed: 0, available: 0, expired: 0 } }
    ])

    const sent = dataStatements(recorder.take())
    expect(sent).toHaveLength(2)
    const aggregate: RecordedStatement = sent[1]
    const sql = collapse(aggregate.sql)
    expect(sql).toMatch(GROUP_CODES)
    expect(sql).not.toMatch(/\bJOIN\b/)
    expect(sql).toMatch(
      / WHERE "public"\."shop_code"\."offer_id" IN \(\$1,\$2\) GROUP BY "public"\."shop_code"\."offer_id", "public"\."shop_code"\."expires_at"/
    )
    expect(aggregate.values.slice(0, 2)).toEqual([9, 4])
  })
})
