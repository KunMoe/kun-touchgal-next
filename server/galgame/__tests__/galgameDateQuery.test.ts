import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import {
  buildGalgameDateFilter,
  canonicalizeGalgameDateQuery
} from '~/server/galgame/galgameQuery'
import { buildReleasedFilter } from '~/server/search/filter-builder'
import type { Prisma } from '~/prisma/generated/prisma/client'

// 发售年月筛选的规范形 (T57) 的性质测试。仓库里没有性质测试库, 用带固定种子的
// PRNG 生成输入, 两个查询构造器的输出各用一个语义求值器在有限全集上展开成命中向量,
// 「语义相同」即命中向量相同

interface DateInput {
  years: string[]
  months: string[]
}

type Random = () => number

// mulberry32: 固定种子, 每次运行生成同一批输入
const createRandom = (seed: number): Random => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(random: Random, values: readonly T[]) =>
  values[Math.floor(random() * values.length)]

// 入口只保证元素是非空的合法字符串, 取值本身不受限: 边缘值也进池子。
// 带 " 与 \ 的值用来走一遍 Meilisearch 字符串的转义
const EDGE_VALUES = ['20', '2020-0', '1', 'x', 'x"y', 'a\\b']
const YEAR_POOL = [
  'all',
  'future',
  'unknown',
  '1999',
  '2020',
  '2021',
  '2024',
  ...EDGE_VALUES
]
const MONTH_POOL = ['all', '01', '02', '12', ...EDGE_VALUES]

// 长度 0..5, 有放回地抽, 重复是常态
const randomArray = (random: Random, pool: readonly string[]) =>
  Array.from({ length: Math.floor(random() * 6) }, () => pick(random, pool))

const randomInput = (random: Random): DateInput => ({
  years: randomArray(random, YEAR_POOL),
  months: randomArray(random, MONTH_POOL)
})

const shuffle = (random: Random, values: readonly string[]) => {
  const copy = [...values]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

const insertAt = (random: Random, values: readonly string[], value: string) => {
  const index = Math.floor(random() * (values.length + 1))
  return [...values.slice(0, index), value, ...values.slice(index)]
}

const duplicateOne = (random: Random, values: readonly string[]) =>
  values.length === 0
    ? [...values]
    : insertAt(random, values, pick(random, values))

const replaceOne = (
  random: Random,
  values: readonly string[],
  value: string
) => {
  if (values.length === 0) {
    return [value]
  }
  const index = Math.floor(random() * values.length)
  return values.map((item, i) => (i === index ? value : item))
}

const removeOne = (random: Random, values: readonly string[]) => {
  const index = Math.floor(random() * values.length)
  return values.filter((_, i) => i !== index)
}

// 下列判定按 T57 之前两个构造器的行为写, 不调用规范化函数, 与被测对象相互独立
const isUnfilteredYears = (years: readonly string[]) =>
  years.length === 0 || years.includes('all')

const hasExactYear = (years: readonly string[]) =>
  years.some(
    (year) => year !== 'all' && year !== 'future' && year !== 'unknown'
  )

// 按 T57 之前的两个构造器, 这些改写不改变语义 (P5 要求规范形对它们不变)
const REWRITES: ((random: Random, input: DateInput) => DateInput)[] = [
  // 顺序无关
  (random, { years, months }) => ({
    years: shuffle(random, years),
    months: shuffle(random, months)
  }),
  // 重复无关
  (random, { years, months }) => ({
    years: duplicateOne(random, years),
    months: duplicateOne(random, months)
  }),
  // 不筛的年份 ([] 与含 all) 可以互换, 月份随意
  (random, input) =>
    isUnfilteredYears(input.years)
      ? {
          years:
            random() < 0.5
              ? []
              : insertAt(random, randomArray(random, YEAR_POOL), 'all'),
          months: randomArray(random, MONTH_POOL)
        }
      : input,
  // 没有具体年份时月份随意 (含空数组)
  (random, input) =>
    hasExactYear(input.years)
      ? input
      : { years: input.years, months: randomArray(random, MONTH_POOL) },
  // 月份含 all 时再加任意月份 (含更多的 all)
  (random, input) =>
    input.months.includes('all')
      ? {
          years: input.years,
          months: shuffle(random, [
            ...input.months,
            ...randomArray(random, MONTH_POOL)
          ])
        }
      : input
]

const rewrite = (random: Random, input: DateInput) => {
  let output = input
  const steps = 1 + Math.floor(random() * 3)
  for (let i = 0; i < steps; i++) {
    output = pick(random, REWRITES)(random, output)
  }
  return output
}

// 任意的单步编辑: 语义可能变也可能不变, 用来逼出「规范形相同而语义不同」
const PERTURBATIONS: ((random: Random, input: DateInput) => DateInput)[] = [
  (random, { years, months }) => ({
    years: replaceOne(random, years, pick(random, YEAR_POOL)),
    months
  }),
  (random, { years, months }) => ({
    years,
    months: replaceOne(random, months, pick(random, MONTH_POOL))
  }),
  (random, { years, months }) => ({ years: removeOne(random, years), months }),
  (random, { years, months }) => ({ years, months: removeOne(random, months) }),
  (random, { years, months }) => ({
    years: insertAt(random, years, pick(random, YEAR_POOL)),
    months
  }),
  (random, { years, months }) => ({
    years,
    months: insertAt(random, months, pick(random, MONTH_POOL))
  }),
  (random, { years, months }) => ({
    years,
    months: insertAt(random, months, 'all')
  })
]

type PairKind = 'rewrite' | 'perturb' | 'random'

interface DatePair {
  kind: PairKind
  x: DateInput
  y: DateInput
}

const SEED = 0x7a57
const CASES = 3000

const PAIRS: DatePair[] = (() => {
  const random = createRandom(SEED)
  const pairs: DatePair[] = []
  for (let i = 0; i < CASES; i++) {
    const x = randomInput(random)
    pairs.push({ kind: 'rewrite', x, y: rewrite(random, x) })
    pairs.push({
      kind: 'perturb',
      x,
      y: pick(random, PERTURBATIONS)(random, rewrite(random, x))
    })
    pairs.push({ kind: 'random', x, y: randomInput(random) })
  }
  return pairs
})()

const INPUTS: DateInput[] = PAIRS.flatMap(({ kind, x, y }) =>
  kind === 'rewrite' ? [x, y] : [y]
)

const sameCanonical = ({ x, y }: DatePair) =>
  isDeepStrictEqual(
    canonicalizeGalgameDateQuery(x.years, x.months),
    canonicalizeGalgameDateQuery(y.years, y.months)
  )

// ---- Prisma: 在 released 字符串的全集上求值 ----

const RELEASED_UNIVERSE = [
  ...new Set([
    'future',
    'unknown',
    '',
    'TBA',
    '2020',
    '2020-01-15',
    '2020-02',
    '2021-12-31',
    '2024-01',
    '1999-12',
    '202',
    '20',
    'x',
    ...YEAR_POOL.flatMap((year) => [
      year,
      ...MONTH_POOL.flatMap((month) => [
        `${year}-${month}`,
        `${year}-${month}-15`
      ])
    ])
  ])
]

// 只认构造器会产出的形状, 认不出的直接抛错, 不静默当成命中或不命中
const matchesPrismaWhere = (where: unknown, released: string): boolean => {
  const node = where as Record<string, unknown>
  const keys = Object.keys(node)
  if (keys.length === 0) {
    return true
  }
  if (keys.length === 1 && Array.isArray(node.OR)) {
    return node.OR.some((child) => matchesPrismaWhere(child, released))
  }
  if (keys.length === 1 && 'released' in node) {
    const condition = node.released
    if (typeof condition === 'string') {
      return released === condition
    }
    const operator = condition as Record<string, unknown>
    if (
      Object.keys(operator).length === 1 &&
      typeof operator.startsWith === 'string'
    ) {
      return released.startsWith(operator.startsWith)
    }
  }
  throw new Error(`认不出的 Prisma 条件: ${JSON.stringify(where)}`)
}

const prismaSemantics = (where: Prisma.patchWhereInput) =>
  RELEASED_UNIVERSE.map((released) =>
    matchesPrismaWhere(where, released) ? '1' : '0'
  ).join('')

// ---- Meilisearch: 在 { releasedYear, releasedMonth } 文档全集上求值 ----

interface ReleasedDoc {
  releasedYear: string
  releasedMonth: string | null
}

const DOC_UNIVERSE: ReleasedDoc[] = ['', '2023', ...YEAR_POOL].flatMap(
  (releasedYear) =>
    [null, '03', ...MONTH_POOL].map((releasedMonth) => ({
      releasedYear,
      releasedMonth
    }))
)

type FilterToken =
  | { type: 'punct'; value: string }
  | { type: 'word'; value: string }
  | { type: 'string'; value: string }

// 只覆盖 buildReleasedFilter 会产出的文法; 字符串里的 \ 转义下一个字符,
// 是 filter-builder 里 quote 的逆
const tokenizeFilter = (filter: string): FilterToken[] => {
  const tokens: FilterToken[] = []
  let i = 0
  while (i < filter.length) {
    const char = filter[i]
    if (char === ' ') {
      i++
    } else if ('()[],'.includes(char)) {
      tokens.push({ type: 'punct', value: char })
      i++
    } else if (char === '"') {
      let value = ''
      i++
      while (filter[i] !== '"') {
        if (filter[i] === '\\') {
          i++
        }
        if (i >= filter.length) {
          throw new Error(`未闭合的字符串: ${filter}`)
        }
        value += filter[i]
        i++
      }
      i++
      tokens.push({ type: 'string', value })
    } else {
      const word = /^[A-Za-z]+/.exec(filter.slice(i))
      if (!word) {
        throw new Error(`认不出的字符 ${char}: ${filter}`)
      }
      tokens.push({ type: 'word', value: word[0] })
      i += word[0].length
    }
  }
  return tokens
}

type DocPredicate = (doc: ReleasedDoc) => boolean

// AND 比 OR 结合得紧, 与 Meilisearch 一致; 空串即不筛
const parseReleasedFilter = (filter: string): DocPredicate => {
  if (filter === '') {
    return () => true
  }
  const tokens = tokenizeFilter(filter)
  let position = 0
  const isNext = (type: FilterToken['type'], value: string) =>
    tokens[position]?.type === type && tokens[position].value === value
  const take = (type: FilterToken['type'], value?: string) => {
    const token = tokens[position]
    if (
      !token ||
      token.type !== type ||
      (value !== undefined && token.value !== value)
    ) {
      throw new Error(`第 ${position} 个记号应为 ${value ?? type}: ${filter}`)
    }
    position++
    return token.value
  }

  const parseOperand = (): DocPredicate => {
    if (isNext('punct', '(')) {
      position++
      const inner = parseDisjunction()
      take('punct', ')')
      return inner
    }
    const field = take('word')
    if (field !== 'releasedYear' && field !== 'releasedMonth') {
      throw new Error(`认不出的字段 ${field}: ${filter}`)
    }
    take('word', 'IN')
    take('punct', '[')
    const values: string[] = []
    if (!isNext('punct', ']')) {
      values.push(take('string'))
      while (isNext('punct', ',')) {
        position++
        values.push(take('string'))
      }
    }
    take('punct', ']')
    return (doc) => {
      const value = doc[field]
      return value !== null && values.includes(value)
    }
  }

  const parseConjunction = (): DocPredicate => {
    const operands = [parseOperand()]
    while (isNext('word', 'AND')) {
      position++
      operands.push(parseOperand())
    }
    return (doc) => operands.every((operand) => operand(doc))
  }

  const parseDisjunction = (): DocPredicate => {
    const operands = [parseConjunction()]
    while (isNext('word', 'OR')) {
      position++
      operands.push(parseConjunction())
    }
    return (doc) => operands.some((operand) => operand(doc))
  }

  const predicate = parseDisjunction()
  if (position !== tokens.length) {
    throw new Error(`多余的记号: ${filter}`)
  }
  return predicate
}

const meiliSemantics = (filter: string) => {
  const predicate = parseReleasedFilter(filter)
  return DOC_UNIVERSE.map((doc) => (predicate(doc) ? '1' : '0')).join('')
}

// ---- 求值器自检: 先确认它们读得懂已知输出, 性质才有意义 ----

describe('语义求值器', () => {
  it('Prisma 条件按相等 / 前缀 / OR 求值', () => {
    const where = {
      OR: [{ released: 'future' }, { released: { startsWith: '2020-01' } }]
    }
    expect(matchesPrismaWhere(where, 'future')).toBe(true)
    expect(matchesPrismaWhere(where, '2020-01-15')).toBe(true)
    expect(matchesPrismaWhere(where, '2020-02')).toBe(false)
    expect(matchesPrismaWhere({}, 'x')).toBe(true)
    expect(() => matchesPrismaWhere({ AND: [] }, 'x')).toThrow()
  })

  it('Meilisearch 表达式按 IN / AND / OR 求值, 转义还原成原值', () => {
    const predicate = parseReleasedFilter(
      '(releasedYear IN ["future"] OR (releasedYear IN ["x\\"y", "a\\\\b"] AND releasedMonth IN ["01"]))'
    )
    expect(predicate({ releasedYear: 'future', releasedMonth: null })).toBe(
      true
    )
    expect(predicate({ releasedYear: 'x"y', releasedMonth: '01' })).toBe(true)
    expect(predicate({ releasedYear: 'a\\b', releasedMonth: '01' })).toBe(true)
    expect(predicate({ releasedYear: 'a\\b', releasedMonth: null })).toBe(false)
    expect(
      parseReleasedFilter('releasedMonth IN []')({
        releasedYear: '2020',
        releasedMonth: '01'
      })
    ).toBe(false)
    expect(() => parseReleasedFilter('releasedYear IN ["x"')).toThrow()
  })
})

// ---- T57 之前的两个构造器: 冻结的参照实现, 逐字照抄, 不随源码改动 ----

const legacyBuildGalgameDateFilter = (
  years: string[],
  months: string[]
): Prisma.patchWhereInput => {
  if (years.includes('all')) {
    return {}
  }

  const dateConditions: Prisma.patchWhereInput[] = []

  if (years.includes('future')) {
    dateConditions.push({ released: 'future' })
  }

  if (years.includes('unknown')) {
    dateConditions.push({ released: 'unknown' })
  }

  const exactYears = years.filter(
    (year) => year !== 'future' && year !== 'unknown'
  )

  if (exactYears.length > 0) {
    if (!months.includes('all')) {
      dateConditions.push(
        ...exactYears.flatMap((year) =>
          months.map((month) => ({
            released: {
              startsWith: `${year}-${month}`
            }
          }))
        )
      )
    } else {
      dateConditions.push(
        ...exactYears.map((year) => ({
          released: {
            startsWith: year
          }
        }))
      )
    }
  }

  return dateConditions.length > 0 ? { OR: dateConditions } : {}
}

const legacyQuote = (value: string) =>
  `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const legacyInStringClause = (field: string, values: string[]) =>
  `${field} IN [${values.map(legacyQuote).join(', ')}]`

const legacyBuildReleasedFilter = (
  years: string[],
  months: string[]
): string => {
  if (years.includes('all')) {
    return ''
  }

  const specialYears = years.filter(
    (year) => year === 'future' || year === 'unknown'
  )
  const exactYears = years.filter(
    (year) => year !== 'future' && year !== 'unknown'
  )

  const clauses: string[] = []
  if (specialYears.length > 0) {
    clauses.push(legacyInStringClause('releasedYear', specialYears))
  }
  if (exactYears.length > 0) {
    const yearClause = legacyInStringClause('releasedYear', exactYears)
    if (months.includes('all')) {
      clauses.push(yearClause)
    } else {
      clauses.push(
        `(${yearClause} AND ${legacyInStringClause('releasedMonth', months)})`
      )
    }
  }

  if (clauses.length === 0) {
    return ''
  }
  return clauses.length === 1 ? clauses[0] : `(${clauses.join(' OR ')})`
}

// ---- 性质 ----

const IMPLEMENTATIONS = [
  {
    name: '现行构造器',
    prisma: buildGalgameDateFilter,
    meili: buildReleasedFilter
  },
  {
    name: 'T57 之前的构造器',
    prisma: legacyBuildGalgameDateFilter,
    meili: legacyBuildReleasedFilter
  }
]

describe('canonicalizeGalgameDateQuery', () => {
  it('生成的输入对里规范形相同的足够多, 性质不是空转', () => {
    const equal = PAIRS.filter(sameCanonical)
    const filtered = equal.filter(
      ({ x }) =>
        canonicalizeGalgameDateQuery(x.years, x.months).kind === 'filtered'
    )
    const distinctFiltered = filtered.filter(
      ({ x, y }) => !isDeepStrictEqual(x, y)
    )
    expect(equal.length).toBeGreaterThan(CASES)
    expect(distinctFiltered.length).toBeGreaterThan(CASES / 2)
  })

  it('P5: 规范形对已知不改变语义的改写不变', () => {
    const counterexample = PAIRS.find(
      (pair) => pair.kind === 'rewrite' && !sameCanonical(pair)
    )
    expect(counterexample).toBeUndefined()
  })

  describe.each(IMPLEMENTATIONS)('$name', ({ prisma, meili }) => {
    it('P1: 规范形相同 ⇒ 两个构造器的语义各自相同', () => {
      const counterexample = PAIRS.find(
        (pair) =>
          sameCanonical(pair) &&
          (prismaSemantics(prisma(pair.x.years, pair.x.months)) !==
            prismaSemantics(prisma(pair.y.years, pair.y.months)) ||
            meiliSemantics(meili(pair.x.years, pair.x.months)) !==
              meiliSemantics(meili(pair.y.years, pair.y.months)))
      )
      expect(counterexample).toBeUndefined()
    })

    it('P2: 规范形为 any ⇒ 两个构造器都不筛', () => {
      const allPrisma = '1'.repeat(RELEASED_UNIVERSE.length)
      const allMeili = '1'.repeat(DOC_UNIVERSE.length)
      const counterexample = INPUTS.find(
        ({ years, months }) =>
          canonicalizeGalgameDateQuery(years, months).kind === 'any' &&
          (prismaSemantics(prisma(years, months)) !== allPrisma ||
            meiliSemantics(meili(years, months)) !== allMeili)
      )
      expect(counterexample).toBeUndefined()
    })
  })

  it('P3: 现行构造器与 T57 之前的语义逐个输入相同', () => {
    const counterexample = INPUTS.find(
      ({ years, months }) =>
        prismaSemantics(buildGalgameDateFilter(years, months)) !==
          prismaSemantics(legacyBuildGalgameDateFilter(years, months)) ||
        meiliSemantics(buildReleasedFilter(years, months)) !==
          meiliSemantics(legacyBuildReleasedFilter(years, months))
    )
    expect(counterexample).toBeUndefined()
  })

  it('P4: 规范形相同 ⇒ 现行构造器的输出逐字相同', () => {
    const counterexample = PAIRS.find(
      (pair) =>
        sameCanonical(pair) &&
        (!isDeepStrictEqual(
          buildGalgameDateFilter(pair.x.years, pair.x.months),
          buildGalgameDateFilter(pair.y.years, pair.y.months)
        ) ||
          buildReleasedFilter(pair.x.years, pair.x.months) !==
            buildReleasedFilter(pair.y.years, pair.y.months))
    )
    expect(counterexample).toBeUndefined()
  })
})
