import { execFileSync } from 'node:child_process'
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'
import { KUN_HIDDEN_COLUMNS } from '~/prisma/columnPolicy'
import eslintConfig from '../../eslint.config.mjs'
import {
  KUN_GUARDED_MODELS,
  KUN_TYPE_AWARE_RULE_NAMES
} from '../kunTypeAware.mjs'

const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
// 类型服务只认磁盘上、且在 tsconfig 里的文件: 拿本文件自己的路径当样例的落点, 它不会过期
const SELF = relative(repoRoot, fileURLToPath(import.meta.url))
// 第一次 lintText 要给整个仓库建 TypeScript program
const TIMEOUT = 120_000

const FLOATING = '@typescript-eslint/no-floating-promises'
const MISUSED = '@typescript-eslint/no-misused-promises'
const IDLE_QUERY = 'kun-typed/no-idle-query'
const WHOLE_ROW = 'kun-typed/no-whole-row'
const REQUIRED_RELATION = 'kun-typed/required-relation'

const eslint = new ESLint({ cwd: repoRoot })

const rulesReported = async (code: string) => {
  const [result] = await eslint.lintText(`${code}\n`, { filePath: SELF })
  expect(
    result.messages.filter((message) => message.fatal),
    '样例应能解析'
  ).toEqual([])
  return result.messages
    .map((message) => message.ruleId)
    .filter((ruleId) => KUN_TYPE_AWARE_RULE_NAMES.includes(ruleId ?? ''))
}

describe('类型感知 lint 子集', { timeout: TIMEOUT }, () => {
  it('登记的就是这五条规则', () => {
    expect(KUN_TYPE_AWARE_RULE_NAMES).toEqual([
      FLOATING,
      MISUSED,
      IDLE_QUERY,
      WHOLE_ROW,
      REQUIRED_RELATION
    ])
  })

  // 连选项一起钉死: 放宽选项 (ignoreIIFE、checksVoidReturn 的其它开关、放行名单) 与关掉
  // 规则一样会让它不再报, 改选项就得来改这里
  it.each([
    'server/db/tx.ts',
    'components/kun/Rating.tsx',
    'server/db/__tests__/tx.test.ts',
    'scripts/postbuild.ts'
  ])('%s 上五条规则都是 error、选项没被放宽, 且带类型信息', async (file) => {
    const config = await eslint.calculateConfigForFile(file)
    expect(config?.rules?.[FLOATING]).toEqual([2, { ignoreVoid: true }])
    expect(config?.rules?.[MISUSED]).toEqual([
      2,
      { checksVoidReturn: { attributes: false } }
    ])
    for (const rule of [IDLE_QUERY, WHOLE_ROW, REQUIRED_RELATION]) {
      expect(config?.rules?.[rule], rule).toEqual([2])
    }
    expect(config?.languageOptions.parserOptions).toMatchObject({
      projectService: true
    })
  })

  // 上面只查了几个路径; 这条查组合后的每一个配置对象, 对一部分文件关掉或降级也算
  it('没有配置块把这五条规则设为 error 以外的级别', () => {
    const downgraded = (
      eslintConfig as Array<{
        files?: unknown
        rules?: Record<string, unknown>
      }>
    ).flatMap((config) =>
      Object.entries(config.rules ?? {})
        .filter(([rule, value]) => {
          const severity = Array.isArray(value) ? value[0] : value
          return (
            KUN_TYPE_AWARE_RULE_NAMES.includes(rule) &&
            severity !== 'error' &&
            severity !== 2
          )
        })
        .map(([rule, value]) => ({ rule, value, files: config.files }))
    )
    expect(downgraded).toEqual([])
  })

  // 这些规则在没有类型信息的文件上一运行就抛错, 不能漏到 TypeScript 之外
  it('不是 TypeScript 的文件不挂这些规则', async () => {
    const config = await eslint.calculateConfigForFile('eslint.config.mjs')
    expect(config?.rules).toBeDefined()
    for (const rule of KUN_TYPE_AWARE_RULE_NAMES) {
      expect(config?.rules?.[rule]?.[0] ?? 0, rule).toBe(0)
    }
  })

  // 行内指令是配置之外的另一个出口: 整段 / 整文件的 eslint-disable 一律不许,
  // 逐行的必须把原因写在同一行。无命中时 git grep 以 1 退出
  it('针对这五条规则的行内 eslint 指令只许逐行、且带 -- 原因', () => {
    const lines = KUN_TYPE_AWARE_RULE_NAMES.flatMap((rule) => {
      try {
        return execFileSync(
          'git',
          [
            'grep',
            '--untracked',
            '-n',
            '-I',
            '-F',
            '-e',
            rule,
            '--',
            '.',
            ':!*.md',
            `:!${SELF}`
          ],
          { cwd: repoRoot, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }
        )
          .split('\n')
          .filter(Boolean)
      } catch (error) {
        if ((error as { status?: number }).status === 1) {
          return []
        }
        throw error
      }
    })
    const directives = lines.filter((line) =>
      /(\/\/|\/\*)\s*eslint(-disable|-enable|\s)/.test(line)
    )
    expect(
      directives.filter(
        (line) =>
          !/eslint-disable-(next-line|line)\b/.test(line) ||
          !/\s--\s+\S/.test(line)
      )
    ).toEqual([])
  })

  // 规则「开着」不等于「还报得出」: no-floating-promises 默认只认声明成内建 Promise 的值
  // (checkThenables 关着), no-idle-query 认惰性结果的类型名。升级 prisma / typescript-eslint /
  // ioredis 之后声明一变, 规则就一声不吭, tsc 照样通过, mock 掉 prisma 的单测也照样通过, 所以这里拿
  // 仓库里真实的类型把每种形状各报一次
  it.each([
    [
      '直接调用 prisma 漏写 await',
      `import { prisma } from '~/prisma'
export const f = async (uid: number) => {
  prisma.orm.public.user.where({ id: uid }).updateAndCount({ bio: 'x' })
}`
    ],
    [
      'kunTx 回调里的 tx 漏写 await',
      `import { kunTx } from '~/server/db/tx'
export const f = (uid: number) =>
  kunTx('probe.case', async (ctx) => {
    ctx.tx.orm.public.user.where({ id: uid }).updateAndCount({ bio: 'x' })
    return 1
  })`
    ],
    [
      '收 KunTx 的 helper 里漏写 await',
      `import type { KunTx } from '~/prisma'
export const f = async (tx: KunTx, uid: number) => {
  tx.orm.public.user.where({ id: uid }).select('id').first()
}`
    ],
    [
      'redis 调用漏写 await',
      `import { redis } from '~/lib/redis'
export const f = async (key: string) => {
  redis.del(key)
}`
    ]
  ])('%s → no-floating-promises', async (_name, code) => {
    expect(await rulesReported(code)).toEqual([FLOATING])
  })

  it.each([
    [
      'forEach 里传 async 回调 (没人等它)',
      `export const f = (ids: number[], g: (id: number) => Promise<void>) => {
  ids.forEach(async (id) => {
    await g(id)
  })
}`
    ],
    // 守卫永远不拦: !Promise 恒为假。tsc 的 TS2801 只报不取反的写法
    [
      '对返回 Promise 的检查取反当条件',
      `export const f = async (allowed: () => Promise<boolean>) => {
  if (!allowed()) {
    return '无权操作'
  }
  return 1
}`
    ]
  ])('%s → no-misused-promises', async (_name, code) => {
    expect(await rulesReported(code)).toEqual([MISUSED])
  })

  // 返回多行的读写与原生查询是惰性的: 不取用就不发出, void 也不取用
  it.each([
    [
      'updateAll 当语句写',
      `import { prisma } from '~/prisma'
export const f = async (uid: number) => {
  prisma.orm.public.game.where({ user_id: uid }).select('id').updateAll({ view: 0 })
}`
    ],
    [
      '列表查询被 void 掉',
      `import { prisma } from '~/prisma'
export const f = (uid: number) => {
  void prisma.orm.public.game.where({ user_id: uid }).all()
}`
    ],
    [
      '事务里的原生查询被 void 掉',
      `import { kunSql } from '~/prisma/builder'
import type { KunTx } from '~/prisma'
export const f = (tx: KunTx) => {
  void tx.query(kunSql\`SELECT 1 AS one\`.returnsRow({ one: 'pg/int4@1' }).build())
}`
    ]
  ])('%s → no-idle-query', async (_name, code) => {
    expect(await rulesReported(code)).toEqual([IDLE_QUERY])
  })

  it('写了 await、接了 .catch 的 Prisma 调用, 与 void 掉的普通 Promise 都不报', async () => {
    expect(
      await rulesReported(`import { prisma } from '~/prisma'
import { redis } from '~/lib/redis'
export const f = async (uid: number, key: string) => {
  await prisma.orm.public.user.where({ id: uid }).updateAndCount({ bio: 'x' })
  await prisma.orm.public.game.where({ user_id: uid }).select('id').updateAll({ view: 0 })
  void prisma.orm.public.game.where({ user_id: uid }).all().toArray().catch(() => [])
  void prisma.orm.public.user.where({ id: uid }).deleteAndCount().catch(() => 0)
  void redis.del(key)
}`)
    ).toEqual([])
  })

  it('整行读取的规则与 prisma/columnPolicy.ts 管同一批表', () => {
    expect([...KUN_GUARDED_MODELS].sort()).toEqual(
      Object.keys(KUN_HIDDEN_COLUMNS).sort()
    )
  })

  it.each([
    ['没写 select 的读', 'user.where({ id }).first()'],
    ['没写 select 的列表', 'shop_code.where({ offer_id: id }).all()'],
    ['没写 select 的写', "user.where({ id }).updateFirst({ bio: 'x' })"],
    [
      '返回整行的创建',
      "oidc_client.create({ client_id: 'x', client_secret: 'x', client_name: 'x' })"
    ],
    [
      'include 进来的整个关系',
      "game.where({ id }).select('id').include('user').first()"
    ],
    [
      '隔了一层的整个关系',
      "game.where({ id }).include('comment', (comments) => comments.select('id').include('user')).all()"
    ]
  ])('%s → no-whole-row', async (_name, query) => {
    expect(
      await rulesReported(`import { prisma } from '~/prisma'
const { user, game, shop_code, oidc_client } = prisma.orm.public
export const f = async (id: number) => [await ${query}, user, game, shop_code, oidc_client]`)
    ).toEqual([WHOLE_ROW])
  })

  it.each([
    ['点名读隐藏列', "user.where({ id }).select('id', 'password').first()"],
    [
      '关系的回调里写了 select',
      "game.where({ id }).include('user', (user) => user.select('id', 'name')).all()"
    ],
    ['只要行数的写', "user.where({ id }).updateAndCount({ bio: 'x' })"],
    ['计数', 'user.aggregate((users) => ({ total: users.count() }))'],
    ['没有隐藏列的表', 'game.where({ id }).first()']
  ])('%s 不报 no-whole-row', async (_name, query) => {
    expect(
      await rulesReported(`import { prisma } from '~/prisma'
const { user, game } = prisma.orm.public
export const f = async (id: number) => [await ${query}, user, game]`)
    ).toEqual([])
  })

  it.each([
    [
      '外键可空的关系',
      "kunModels.game_tag.fragment((tags) => tags.select('id').include('user', (user) => kunRequired(user.select('id'))))"
    ],
    [
      '反向的一对一',
      "kunModels.game.fragment((games) => games.select('id').include('rating_stat', (stat) => kunRequired(stat.select('count'))))"
    ],
    [
      '不写在 include 的回调里',
      "kunModels.game.fragment((games) => kunRequired(games.select('id')))"
    ],
    [
      '先存进变量再交给 include',
      "((related: any) => kunModels.game.fragment((games) => games.select('id').include('user', () => related)))(kunRequired(kunModels.user.select('id')))"
    ]
  ])('kunRequired 套在%s上 → required-relation', async (_name, fragment) => {
    expect(
      await rulesReported(`import { kunModels, kunRequired } from '~/prisma/builder'
export const probe = ${fragment}`)
    ).toEqual([REQUIRED_RELATION])
  })

  it('kunRequired 套在外键非空的关系上不报', async () => {
    expect(
      await rulesReported(`import { kunModels, kunRequired } from '~/prisma/builder'
export const probe = kunModels.game.fragment((games) =>
  games.select('id').include('user', (user) => kunRequired(user.select('id', 'name')))
)`)
    ).toEqual([])
  })
})
