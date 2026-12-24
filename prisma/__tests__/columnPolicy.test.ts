import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest'
import { kunContract } from '~/prisma/builder'
import { createSqlRecorder } from '~/prisma/__tests__/support/sqlRecorder'
import { KUN_HIDDEN_COLUMNS } from '~/prisma/columnPolicy'

// 列级分级表 (prisma/columnPolicy.ts) 与拦整行读取的中间件 (prisma/hiddenColumnGuard.ts)。
// 业务测试都 mock 了 ~/prisma/index; 这里用录制客户端 (真实的查询编译器, 与线上同一组中间件) 看
// 什么读得出去、什么在发出之前就被拒绝。

const HIDDEN_USER_COLUMNS = [
  'email',
  'password',
  'two_factor_secret',
  'two_factor_backup',
  'ip',
  'last_login_time'
] as const

const recorder = createSqlRecorder()
const { prisma } = recorder
const { user, oidc_client, shop_code, shop_order, game_resource } =
  prisma.orm.public

beforeEach(() => {
  recorder.reset()
})

const columnsOf = (table: 'user' | 'oidc_client' | 'shop_code') =>
  Object.keys(
    kunContract.storage.namespaces.public.entries.table[table].columns
  )

// 下面故意写不带 select 的读写: 这正是 lint 的 kun-typed/no-whole-row 要拦的写法, 这里看的是
// 绕过了 lint (拼出来的查询、别处来的集合) 之后运行时还拦不拦。条件与列照常检查类型, 只在交给终结方法
// 之前把行类型抹掉
type AnyRow = { all(): PromiseLike<unknown> } & Record<
  'first' | 'deleteFirst',
  () => Promise<unknown>
> &
  Record<'create' | 'updateFirst', (data: object) => Promise<unknown>>
const wholeRow = (query: unknown) => query as AnyRow

// 语句没有发给库: 是被拒绝的, 不是发出去之后才报错
const expectRefused = async (run: () => PromiseLike<unknown>) => {
  await expect((async () => run())()).rejects.toThrow('整行读取被拒绝')
  const sent = (() => {
    try {
      return recorder.take().map(({ sql }) => sql)
    } catch {
      return []
    }
  })()
  expect(sent.filter((sql) => !/^(BEGIN|ROLLBACK)/.test(sql))).toEqual([])
}

describe('分级表', () => {
  it('被隐藏的列与清单逐项一致', () => {
    expect([...KUN_HIDDEN_COLUMNS.user].sort()).toEqual(
      [...HIDDEN_USER_COLUMNS].sort()
    )
    // 第二个见证: 分级表里改了某列的类别, 这条类型断言要跟着改 (tsc 检查)
    expectTypeOf<(typeof KUN_HIDDEN_COLUMNS.user)[number]>().toEqualTypeOf<
      (typeof HIDDEN_USER_COLUMNS)[number]
    >()
    expect(KUN_HIDDEN_COLUMNS.oidc_client).toEqual(['client_secret'])
    expect(KUN_HIDDEN_COLUMNS.shop_code).toEqual(['code'])
  })

  // 写错表名或列名时守卫静默失效
  it('登记的表与列都在契约里', () => {
    for (const table of ['user', 'oidc_client', 'shop_code'] as const) {
      expect(columnsOf(table)).toEqual(
        expect.arrayContaining([...KUN_HIDDEN_COLUMNS[table]])
      )
    }
  })
})

describe('整行读取在发出之前被拒绝', () => {
  it.each([
    ['user', () => wholeRow(user.where({ id: 1 })).first()],
    [
      'user 的列表',
      () => wholeRow(user.orderBy((row) => row.id.asc()).limit(2)).all()
    ],
    ['oidc_client', () => wholeRow(oidc_client.where({ id: 1 })).first()],
    ['shop_code', () => wholeRow(shop_code.where({ id: 1 })).first()]
  ])('%s', async (_name, run) => {
    await expectRefused(run)
  })

  it('事务回调拿到的 tx 同样', async () => {
    await expectRefused(() =>
      prisma.transaction((tx) =>
        wholeRow(tx.orm.public.user.where({ id: 1 })).first()
      )
    )
  })

  it('include 进来的整个关系, 隔几层都一样', async () => {
    await expectRefused(() =>
      wholeRow(
        game_resource.where({ id: 1 }).select('id').include('user')
      ).first()
    )
    await expectRefused(() =>
      wholeRow(shop_order.where({ id: 1 }).select('id').include('code')).first()
    )
    await expectRefused(() =>
      wholeRow(
        prisma.orm.public.game
          .where({ id: 1 })
          .select('id')
          .include('comment', (comment) => comment.select('id').include('user'))
      ).first()
    )
  })

  it('写操作返回的整行', async () => {
    await expectRefused(() =>
      wholeRow(user.where({ id: 1 })).updateFirst({ bio: 'x' })
    )
    await expectRefused(() => wholeRow(user.where({ id: 1 })).deleteFirst())
    await expectRefused(() =>
      wholeRow(user).create({
        name: 'kun',
        email: 'kun@example.com',
        password: 'hash'
      })
    )
  })

  // 把全部列名写一遍等于整行读取
  it('select 里列出了全部列', async () => {
    const columns = columnsOf('shop_code') as Parameters<
      typeof shop_code.select
    >
    await expectRefused(() =>
      wholeRow(shop_code.where({ id: 1 }).select(...columns)).first()
    )
  })
})

describe('点名取回与不返回行的写照常放行', () => {
  it('select 写出的列读得到, 语句里没有别的隐藏列', async () => {
    await user.where({ id: 1 }).select('id', 'password').first()

    const [read] = recorder.take()
    expect(read.sql).toContain('"password"')
    for (const column of HIDDEN_USER_COLUMNS) {
      if (column !== 'password') {
        expect(read.sql).not.toContain(`"${column}"`)
      }
    }
  })

  it('关系的回调里写了 select', async () => {
    await shop_order
      .where({ id: 1 })
      .select('id')
      .include('code', (code) => code.select('code'))
      .first()

    expect(recorder.take()[0].sql).toContain('"shop_code"."code"')
  })

  it('只要行数的写、计数与聚合不受限', async () => {
    await user.where({ id: 1 }).updateAndCount({ bio: '' })
    await user.where({ id: 1 }).deleteAndCount()
    await user.aggregate((row) => ({ total: row.count() }))
    await user
      .where({ id: 1 })
      .select('id')
      .include('game', (game) => game.count())
      .first()

    expect(recorder.take()).toHaveLength(4)
  })

  it('没有隐藏列的表可以整行读', async () => {
    await game_resource.where({ id: 1 }).first()

    expect(recorder.take()).toHaveLength(1)
  })
})
