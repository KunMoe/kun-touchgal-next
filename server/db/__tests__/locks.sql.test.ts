import { beforeEach, describe, expect, it } from 'vitest'
import { createSqlRecorder } from '~/prisma/__tests__/support/sqlRecorder'
import { expectSameClientTransaction } from '~/prisma/__tests__/support/sqlShape'
import {
  ADVISORY_DOMAIN,
  EXTERNAL_ADVISORY_DOMAIN,
  RETIRED_ADVISORY_DOMAIN,
  assertInteractiveTx,
  lockAdvisory,
  lockGameRows
} from '~/server/db/locks'

// 锁 helper 依赖的 Prisma 行为, 不连库: 事务客户端与顶层客户端分得开, 锁语句与 BEGIN / COMMIT
// 发在同一条连接上, 参数按整数绑定。锁到了库里是否真的互斥、持有到什么时候,
// 由 locks.db.test.ts 与 app/api/game/favorite/__tests__/route.db.test.ts 在真库上看

const recorder = createSqlRecorder()
const { prisma } = recorder

const collapse = (sql: string) => sql.replace(/\s+/g, ' ').trim()

beforeEach(() => {
  recorder.reset()
})

describe('assertInteractiveTx', () => {
  // 判据是「只有顶层客户端有 connect」。升级后这里变红: 先找还有没有别的键能分开两种客户端;
  // 找不到就连同断言一起去掉, 不要改成恒通过
  it('顶层客户端被拒绝, 事务回调拿到的客户端放行', async () => {
    expect(() => assertInteractiveTx(prisma)).toThrow('事务客户端')

    await prisma.transaction(async (tx) => {
      expect(() => assertInteractiveTx(tx)).not.toThrow()
    })
  })

  // transaction 在两种客户端上都有 (事务里的是保存点), 所以判据不能是它
  it('transaction 分不开两种客户端', async () => {
    expect('transaction' in prisma).toBe(true)
    await prisma.transaction(async (tx) => {
      expect('transaction' in tx).toBe(true)
    })
  })
})

describe('lockGameRows', () => {
  it('一条按 id 升序的 FOR NO KEY UPDATE, 与随后的写在同一个事务里', async () => {
    await prisma.transaction(async (tx) => {
      await lockGameRows(tx, [20, 10])
      await tx.orm.public.game
        .where({ id: 10 })
        .updateAndCount({ resource_update_time: new Date(0) })
    })

    const [lock] = expectSameClientTransaction(recorder.take(), [
      /^SELECT "game"\."id" AS "id" FROM "public"\."game" WHERE "game"\."id" IN \(\$1, \$2\) ORDER BY "game"\."id" ASC FOR NO KEY UPDATE OF "game"$/,
      /^UPDATE "public"\."game"/
    ])
    expect(lock.values).toEqual([20, 10])
  })

  it('没有 id 时不发语句', async () => {
    await prisma.transaction(async (tx) => {
      await lockGameRows(tx, [])
    })

    expect(recorder.take().map(({ sql }) => sql)).toEqual(['BEGIN', 'COMMIT'])
  })

  // 顶层客户端上的行锁在语句结束时就放了: 直接拒绝, 一条语句都不发
  it('拿到顶层客户端时抛错, 不发锁语句', async () => {
    await expect(lockGameRows(prisma, [1])).rejects.toThrow('事务客户端')
    await expect(lockGameRows(prisma, [])).rejects.toThrow('事务客户端')

    expect(() => recorder.take()).toThrow('没有录到任何语句')
  })
})

describe('lockAdvisory', () => {
  // pg_advisory_xact_lock 的两参数重载只有 (int, int) 一个, 占位符不写类型库也推得出
  it('单个键: 两个参数都以整数绑定, 与随后的写在同一个事务里', async () => {
    await prisma.transaction(async (tx) => {
      await lockAdvisory(tx, 'ratingStat', 5)
      await tx.orm.public.game_rating_stat
        .where({ game_id: 5 })
        .deleteAndCount()
    })

    const [lock] = expectSameClientTransaction(recorder.take(), [
      /^SELECT pg_advisory_xact_lock\(\$1, \$2\)$/,
      /^DELETE FROM "public"\."game_rating_stat"/
    ])
    expect(lock.values).toEqual([ADVISORY_DOMAIN.ratingStat, 5])
  })

  it('一组键: 一条语句按键升序逐个取, 键绑成一个参数', async () => {
    await prisma.transaction(async (tx) => {
      await lockAdvisory(tx, 'ratingStat', [42, 7])
    })

    const [lock] = expectSameClientTransaction(recorder.take(), [
      /^SELECT pg_advisory_xact_lock/
    ])
    expect(collapse(lock.sql)).toBe(
      "SELECT pg_advisory_xact_lock($1, ordered.key) FROM unnest(string_to_array($2, ',')::int[]) AS ordered(key) ORDER BY ordered.key"
    )
    expect(lock.values).toEqual([ADVISORY_DOMAIN.ratingStat, '42,7'])
  })

  it('拿到顶层客户端时抛错, 不发锁语句', async () => {
    await expect(lockAdvisory(prisma, 'mailCampaign', 0)).rejects.toThrow(
      '事务客户端'
    )
    await expect(lockAdvisory(prisma, 'ratingStat', [1, 2])).rejects.toThrow(
      '事务客户端'
    )

    expect(() => recorder.take()).toThrow('没有录到任何语句')
  })
})

describe('通告锁域登记', () => {
  // 域号落在库的锁表里: 两个域撞号就成了同一把锁。退役的号 (481001、481003、481004) 留在
  // 登记里占着, 不复用
  it('在用、库外持有与退役的域号各不相同, 退役的号还占着', () => {
    const numbers = [
      ...Object.values(ADVISORY_DOMAIN),
      ...Object.values(EXTERNAL_ADVISORY_DOMAIN),
      ...Object.values(RETIRED_ADVISORY_DOMAIN)
    ]
    expect(new Set(numbers).size).toBe(numbers.length)
    expect(Object.values(RETIRED_ADVISORY_DOMAIN)).toEqual(
      expect.arrayContaining([481001, 481003, 481004])
    )
  })
})
