import { expect } from 'vitest'
import type { RecordedStatement } from '~/prisma/__tests__/support/sqlRecorder'

// 录到的 INSERT 里写入了什么: 按列名把每个 VALUES 元组与绑定的参数配成对象。比的是列的集合与
// 各列的值, 不比列的先后 (上游调整列顺序不该让断言变红)。只认 Prisma 发出的
// INSERT INTO "schema"."table" ("列", …) VALUES ($n, …), (…) [ON CONFLICT …] [RETURNING …] 形状,
// 认不出就失败
export const insertedRows = (statement: RecordedStatement) => {
  const sql = statement.sql.replace(/\s+/g, ' ').trim()
  const match =
    /^INSERT INTO (?:"[^"]+"\.)?"[^"]+" \(([^)]*)\) VALUES (.+?)(?: ON CONFLICT .*| RETURNING .*)?$/.exec(
      sql
    )
  expect(match, `认不出的 INSERT: ${sql}`).not.toBeNull()
  const [, columnList, tupleList] = match as RegExpExecArray
  const columns = columnList
    .split(',')
    .map((column) => column.trim().replace(/^"|"$/g, ''))
  return [...tupleList.matchAll(/\(([^)]*)\)/g)].map(([, tuple]) => {
    const placeholders = tuple.split(',').map((part) => part.trim())
    expect(placeholders).toHaveLength(columns.length)
    return Object.fromEntries(
      columns.map((column, index) => {
        const placeholder = /^\$(\d+)(?:::\w+)?$/.exec(placeholders[index])
        expect(placeholder, `${column} 不是绑定参数`).not.toBeNull()
        return [
          column,
          statement.values[Number((placeholder as RegExpExecArray)[1]) - 1]
        ]
      })
    )
  })
}
