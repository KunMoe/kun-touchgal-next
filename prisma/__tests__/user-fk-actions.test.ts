import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { USER_REFERENCES } from '~/server/account/userReferences'
import type { UserReferenceAction } from '~/server/account/userReferences'

// 指向 user 的外键与账号删除语义表 (server/account/userReferences.ts) 一一对应: 新增外键
// 必须先在表里归类, 表里归了类的外键 onDelete 必须与归类相符。读的是 schema 文本, 与库里
// 实际约束的一致由迁移回放 (CI 的 db-replay) 兜底
const schemaDir = fileURLToPath(new URL('../schema/', import.meta.url))

const schemaTexts = readdirSync(schemaDir)
  .filter((file) => file.endsWith('.prisma'))
  .map((file) => readFileSync(`${schemaDir}${file}`, 'utf8'))

const userForeignKeys = schemaTexts
  .flatMap((text) => [...text.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)])
  .flatMap(([, model, body]) =>
    [
      ...body.matchAll(
        /^\s*\w+\s+user(\??)\s+@relation\(([^)]*fields: \[(\w+)\][^)]*)\)/gm
      )
    ].map(([, optionalRelation, args, column]) => ({
      name: `${model}.${column}`,
      onDelete: /onDelete: (\w+)/.exec(args)?.[1] ?? '(default)',
      relationOptional: optionalRelation === '?',
      columnOptional: new RegExp(`^\\s*${column}\\s+Int\\?`, 'm').test(body)
    }))
  )

const expectedOnDelete: Record<UserReferenceAction, string> = {
  cascade: 'Cascade',
  'set-null': 'SetNull',
  // C 片 (改 NoAction, 收尾把 P2003 当作未清完) 落地之前, purge 外键仍是 Cascade:
  // 清除器漏掉的行由库兜底删掉, 而不是让删号 500
  purge: 'Cascade'
}

describe('user 外键与账号删除语义表', () => {
  it('schema 里的 user 外键与语义表的键双向相等', () => {
    expect(userForeignKeys.map((fk) => fk.name).sort()).toEqual(
      Object.keys(USER_REFERENCES).sort()
    )
  })

  // 上面的解析只认一种写法 (类型后面紧跟 @relation、fields: [单列])。换一种写法的外键解析不到,
  // 要是它又没登记, 两边各少一条、照样相等。拿宽得多的判据「类型是 user 的字段」再数一遍, 个数
  // 必须与解析出来的相同。只比个数, 拦的是写法走样, 不是刻意构造的抵消。
  // 现在类型是 user 的字段都持有外键。将来出现 user 一侧持有外键的一对一关系, 对面那个不带
  // fields 的 user? 反向字段也会被数到, 这条用例会红: 到时在判据里把它排除
  it('类型是 user 的字段都被解析成了外键', () => {
    const userTypedFields = schemaTexts.flatMap((text) => [
      ...text.matchAll(/^[ \t]*(?!model[ \t])\w+[ \t]+user\??(?=\s|@|$)/gm)
    ])
    expect(userTypedFields).toHaveLength(userForeignKeys.length)
  })

  it.each(userForeignKeys)('$name', (fk) => {
    const action: UserReferenceAction =
      USER_REFERENCES[fk.name as keyof typeof USER_REFERENCES]
    expect(fk.onDelete).toBe(expectedOnDelete[action])
    // 断开归属要求外键列可空; 反过来不要求, user_message 的两列本来就可空
    if (action === 'set-null') {
      expect(fk.relationOptional).toBe(true)
      expect(fk.columnOptional).toBe(true)
    }
  })
})
