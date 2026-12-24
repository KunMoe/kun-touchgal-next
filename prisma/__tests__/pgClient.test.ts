import { describe, expect, it } from 'vitest'
import { statementNameOf, withStatementNames } from '~/prisma/pgClient'

describe('statementNameOf', () => {
  const sql3 = 'SELECT "id" FROM "game" WHERE "id" IN ($1, $2, $3)'
  const sql5 = 'SELECT "id" FROM "game" WHERE "id" IN ($1, $2, $3, $4, $5)'

  it('同一段文本得到同一个名字, 不同的文本得到不同的名字', () => {
    expect(statementNameOf(sql3)).toBe(statementNameOf(sql3))
    expect(statementNameOf(sql3)).not.toBe(statementNameOf(sql5))
  })

  // PostgreSQL 的标识符最长 63 个字符, 超出的部分被截掉, 两条语句就可能撞名
  it('是 40 位十六进制, 不超过语句名的长度上限', () => {
    expect(statementNameOf(sql3)).toMatch(/^[0-9a-f]{40}$/)
  })
})

describe('withStatementNames', () => {
  const sent: unknown[][] = []
  const Client = withStatementNames(
    class {
      query(...args: unknown[]) {
        sent.push(args)
        return args[0]
      }
    }
  )
  const query = (...args: [unknown, ...unknown[]]) => {
    sent.length = 0
    new Client().query(...args)
    return sent[0]
  }

  it('带参数数组的语句补上按文本派生的名字, 其余字段与参数原样带过去', () => {
    const callback = () => {}
    expect(
      query({ name: undefined, text: 'SELECT $1', values: [1] }, callback)
    ).toEqual([
      { name: statementNameOf('SELECT $1'), text: 'SELECT $1', values: [1] },
      callback
    ])
  })

  it.each([
    ['事务控制语句 (裸字符串)', 'BEGIN'],
    ['驱动的探活语句 (没有 values)', { text: '', query_timeout: 5000 }],
    [
      '已经有名字的 (prisma.prepare)',
      { name: 'p1', text: 'SELECT 1', values: [] }
    ],
    ['自己管提交的 (游标)', { text: 'SELECT 1', values: [], submit() {} }]
  ])('%s 原样发出', (_name, statement) => {
    expect(query(statement)[0]).toBe(statement)
  })
})
