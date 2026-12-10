import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as theme from '@heroui/theme'
import { twMerge } from 'tailwind-merge'
import { compile } from 'tailwindcss'
import { describe, expect, it } from 'vitest'
import { resolveV2 } from '../engine'
import type { V2Def, V2Props, V2Resolved } from '../engine'
import { v2TwMerge, v2TwMergeConfig } from '../merge'
import { toStockScale, toStockScaleInSelector, V2_STOCK_SCALE } from '../scale'
import * as alert from '../alert.gen'
import * as autocomplete from '../autocomplete.gen'
import * as avatar from '../avatar.gen'
import * as button from '../button.gen'
import * as card from '../card.gen'
import * as checkbox from '../checkbox.gen'
import * as chip from '../chip.gen'
import * as divider from '../divider.gen'
import * as drawer from '../drawer.gen'
import * as dropdown from '../dropdown.gen'
import * as image from '../image.gen'
import * as input from '../input.gen'
import * as link from '../link.gen'
import * as listbox from '../listbox.gen'
import * as menu from '../menu.gen'
import * as modal from '../modal.gen'
import * as navbar from '../navbar.gen'
import * as pagination from '../pagination.gen'
import * as popover from '../popover.gen'
import * as progress from '../progress.gen'
import * as radio from '../radio.gen'
import * as scrollShadow from '../scroll-shadow.gen'
import * as select from '../select.gen'
import * as skeleton from '../skeleton.gen'
import * as slider from '../slider.gen'
import * as snippet from '../snippet.gen'
import * as spacer from '../spacer.gen'
import * as spinner from '../spinner.gen'
import * as tableGen from '../table.gen'
import * as tabs from '../tabs.gen'
import * as toggle from '../toggle.gen'
import * as user from '../user.gen'

// 过渡期的测试: 只在 @heroui/theme 还装着的时候有意义, 随主题包一起删掉 (删包的那次改动连同这个
// 文件一起删, 留下的 engine.test.ts / merge.test.ts 不依赖主题包)。它核对:
// 1. 冻结的表与主题包现在的 tv() 定义逐项相同 (没有被手改, 主题包也没换版本)
// 2. 回放: 每张表在一组确定的变体组合上, 经 engine.ts 解析的结果与主题包自己的 tv() 输出逐字相同
//    (主题包的输出先套上 scale.ts 的刻度换名、同一口味的前缀改写与 solid 线型补丁, 规则见
//    engine.ts 文件头)。回放之外两边不同的只有这三样改写
// 3. merge.ts 抄来的合并配置与主题包的 twMergeConfig 相同
// 4. scale.ts 的每一对: 经站点的样式入口 styles/tailwind.css 编译出的声明取值相同 (已知的写法差异
//    钉住), 在 v2 的合并配置里同组
// 5. 引擎解析出的每个槽位再经默认配置的 tailwind-merge 合并, 一个类都不少 (已知例外逐条登记)
//
// 回放的组合 (每个主题函数算一组, 与口味无关, 各口味的表共用): 取值轴是每个变体的全部取值加「不传」
// (布尔轴 true / false 都取), 以及 compound 条件里出现的表外属性 (button 的 isRounded)。全组合不超过
// FULL_PRODUCT_LIMIT 的表跑全组合; 超过的 (select、input、table、slider、button、chip 等, 全组合合计约
// 4100 万) 跑两两覆盖 (任意两个轴的任意两个取值至少同现一次) 加每组 compound 条件键的全组合 (其余轴
// 不传)。另外每个轴单独传一次 null。合计约 8100 组、9300 次解析, 本机约 1.5 秒; 第 5 项用同一组组合。
// 更大范围的离线核对 (每个函数 2 万组以上, 含其余轴也变化的 compound 组合) 由生成器旁的
// verify-v2-tables.mjs 做, 生成器与它都不在仓库里。

type Flavor = 'v2' | 'rac' | 'pseudo'

type TvSlots = Record<string, (props?: V2Props) => string | undefined>

type TvFn = ((props?: V2Props) => string | undefined | TvSlots) & {
  base?: unknown
  slots?: Record<string, unknown>
  variants?: Record<string, unknown>
  compoundVariants?: Record<string, unknown>[]
  compoundSlots?: Record<string, unknown>[]
  defaultVariants?: Record<string, unknown>
}

const themeExports = theme as unknown as Record<string, unknown>

// 文件名 → 模块; 与目录里的 *.gen.ts 一一对应 (下面的测试核对), 新增一张表要在这里登记
const MODULES: Record<string, Record<string, unknown>> = {
  alert,
  autocomplete,
  avatar,
  button,
  card,
  checkbox,
  chip,
  divider,
  drawer,
  dropdown,
  image,
  input,
  link,
  listbox,
  menu,
  modal,
  navbar,
  pagination,
  popover,
  progress,
  radio,
  'scroll-shadow': scrollShadow,
  select,
  skeleton,
  slider,
  snippet,
  spacer,
  spinner,
  table: tableGen,
  tabs,
  toggle,
  user
}

// 口味的前缀改写, 与生成器 (b1/gen/flavor.mjs) 各写一份: 这里是独立的第二份实现, 两边不一致时漂移核对变红。
// 刻度换名同样各写一份: 这里用 scale.ts, 生成器用它自己的 b1/gen/scale.mjs
const FLAVOR_PREFIXES: Record<Flavor, readonly (readonly [string, string])[]> =
  {
    v2: [],
    rac: [
      ['data-[hover=true]:', 'data-[hovered=true]:'],
      ['data-[focus=true]:', 'data-[focused=true]:']
    ],
    pseudo: [
      ['data-[hover=true]:', 'hover:'],
      ['data-[pressed=true]:', 'active:'],
      ['data-[focus-visible=true]:', 'focus-visible:']
    ]
  }

// 拆成「前缀 (含最后一个不在括号里的冒号) / 感叹号 / 工具类」
const splitToken = (token: string) => {
  let depth = 0
  let cut = -1
  for (let i = 0; i < token.length; i++) {
    const ch = token[i]
    if (ch === '[' || ch === '(') {
      depth++
    } else if (ch === ']' || ch === ')') {
      depth--
    } else if (ch === ':' && depth === 0) {
      cut = i
    }
  }
  const rest = token.slice(cut + 1)
  const bang = rest.startsWith('!') ? '!' : ''
  return [token.slice(0, cut + 1), bang, rest.slice(bang.length)] as const
}

// 拼出来写: 这个文件在 Tailwind 的源码扫描范围里, 写成字面量会让站点的 CSS 多出这两条规则
const OUTLINE_SOLID = 'outline-' + 'solid'
const OUTLINE_2 = 'outline-' + '2'

const flavorClasses = (classes: string, flavor: Flavor) => {
  const out: string[] = []
  for (const token of classes.split(/\s+/).filter(Boolean)) {
    const [prefix0, bang, utility] = splitToken(token)
    let prefix = prefix0
    for (const [from, to] of FLAVOR_PREFIXES[flavor]) {
      prefix = prefix.split(from).join(to)
    }
    prefix = toStockScaleInSelector(prefix)
    out.push(`${prefix}${bang}${toStockScale(utility)}`)
    if (utility === OUTLINE_2 && prefix) {
      out.push(`${prefix}${OUTLINE_SOLID}`)
    }
  }
  return out.join(' ')
}

const flavorDeep = (value: unknown, flavor: Flavor): unknown => {
  if (typeof value === 'string') {
    return flavorClasses(value, flavor)
  }
  if (Array.isArray(value)) {
    return value.map((item) => flavorDeep(item, flavor))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, flavorDeep(v, flavor)])
    )
  }
  return value
}

const flavorCompounds = (list: Record<string, unknown>[], flavor: Flavor) =>
  list.map(({ class: cls, className, ...conditions }) => {
    for (const [key, value] of Object.entries(conditions)) {
      // JSON 会丢掉值为 undefined 的条件, 而 tv 把它当成「必须为空」: 冻结会改变语义
      if (value === undefined) {
        throw new Error(`compound 条件 ${key} 为 undefined, 不能冻结`)
      }
    }
    return {
      ...conditions,
      ...(cls !== undefined ? { class: flavorDeep(cls, flavor) } : {}),
      ...(className !== undefined
        ? { className: flavorDeep(className, flavor) }
        : {})
    }
  })

const freeze = (fn: TvFn, flavor: Flavor): unknown => {
  const def: Record<string, unknown> = {}
  if (fn.slots && Object.keys(fn.slots).length > 0) {
    // 有槽位时 tv 总会补一个 base 槽 (表里没写 base 类就是 undefined); JSON 会丢掉这个键, 解析器就
    // 不出这个槽了, 所以冻结成 null
    def.slots = Object.fromEntries(
      Object.entries(fn.slots).map(([slot, value]) => [
        slot,
        value === undefined ? null : flavorDeep(value, flavor)
      ])
    )
  } else if (fn.base !== undefined) {
    def.base = flavorDeep(fn.base, flavor)
  }
  def.variants = flavorDeep(fn.variants ?? {}, flavor)
  if (fn.compoundVariants?.length) {
    def.compoundVariants = flavorCompounds(fn.compoundVariants, flavor)
  }
  if (fn.compoundSlots?.length) {
    def.compoundSlots = flavorCompounds(fn.compoundSlots, flavor)
  }
  if (fn.defaultVariants && Object.keys(fn.defaultVariants).length > 0) {
    def.defaultVariants = fn.defaultVariants
  }
  return JSON.parse(JSON.stringify(def))
}

interface TableEntry {
  file: string
  exportName: string
  themeName: string
  flavor: Flavor
  def: V2Def
}

// 导出名 → 主题函数名与口味: v2MenuItemRac → menuItem + rac
const parseExportName = (exportName: string) => {
  const match = /^v2([A-Z]\w*?)(Rac|Pseudo)?$/.exec(exportName)
  if (!match) {
    throw new Error(`导出名不合约定: ${exportName}`)
  }
  const flavor: Flavor =
    match[2] === 'Rac' ? 'rac' : match[2] === 'Pseudo' ? 'pseudo' : 'v2'
  return {
    themeName: match[1][0].toLowerCase() + match[1].slice(1),
    flavor
  }
}

const TABLES: TableEntry[] = Object.entries(MODULES).flatMap(([file, mod]) =>
  Object.entries(mod)
    .filter(([, value]) => typeof value === 'object')
    .map(([exportName, value]) => ({
      file,
      exportName,
      ...parseExportName(exportName),
      def: value as V2Def
    }))
)

const tvOf = (themeName: string) => {
  const fn = themeExports[themeName]
  if (typeof fn !== 'function') {
    throw new Error(`@heroui/theme 没有 ${themeName}`)
  }
  return fn as TvFn
}

// ---------- 回放的组合 ----------

const FULL_PRODUCT_LIMIT = 2048

type Axis = readonly [string, readonly unknown[]]

const toProp = (option: string): unknown =>
  option === 'true' ? true : option === 'false' ? false : option

const conditionEntries = (def: V2Def) =>
  [...(def.compoundVariants ?? []), ...(def.compoundSlots ?? [])].map(
    ({ class: _cls, className: _className, slots: _slots, ...conditions }) =>
      conditions
  )

const axesOf = (def: V2Def): Axis[] => {
  const values = new Map<string, unknown[]>()
  const add = (key: string, value: unknown) => {
    const list = values.get(key) ?? [undefined]
    if (!list.includes(value)) {
      list.push(value)
    }
    values.set(key, list)
  }
  for (const [key, options] of Object.entries(def.variants)) {
    values.set(key, values.get(key) ?? [undefined])
    for (const option of Object.keys(options)) {
      add(key, toProp(option))
    }
  }
  for (const conditions of conditionEntries(def)) {
    for (const [key, expected] of Object.entries(conditions)) {
      for (const value of Array.isArray(expected) ? expected : [expected]) {
        add(key, value)
      }
    }
  }
  // 布尔轴两个值都要有: 只写了 true 键的变体, false 与「不传」走的是不同的分支
  for (const [key, list] of values) {
    if (list.includes(true) || list.includes(false)) {
      add(key, true)
      add(key, false)
    }
  }
  return [...values]
}

const rowKey = (row: V2Props) =>
  JSON.stringify(
    Object.entries(row)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
  )

const product = (axes: readonly Axis[]): V2Props[] =>
  axes.reduce<V2Props[]>(
    (rows, [key, list]) =>
      rows.flatMap((row) => list.map((value) => ({ ...row, [key]: value }))),
    [{}]
  )

// 贪心的两两覆盖: 每一行先放一个还没覆盖的取值对, 其余轴依次取「能新覆盖的取值对最多」的值 (并列取
// 靠前的, 通常是「不传」)。行数远少于逐对各出一行, 覆盖面相同
const pairwise = (axes: readonly Axis[]): V2Props[] => {
  const uncovered = new Map<string, readonly [number, number, number, number]>()
  const pairId = (i: number, a: number, j: number, b: number) =>
    `${i}:${a}|${j}:${b}`
  for (let i = 0; i < axes.length; i++) {
    for (let j = i + 1; j < axes.length; j++) {
      for (let a = 0; a < axes[i][1].length; a++) {
        for (let b = 0; b < axes[j][1].length; b++) {
          uncovered.set(pairId(i, a, j, b), [i, a, j, b])
        }
      }
    }
  }
  const rows: V2Props[] = []
  for (const [, [i, a, j, b]] of uncovered) {
    const pick = axes.map(() => -1)
    pick[i] = a
    pick[j] = b
    for (let k = 0; k < axes.length; k++) {
      if (pick[k] !== -1) {
        continue
      }
      let best = 0
      let bestGain = -1
      for (let v = 0; v < axes[k][1].length; v++) {
        let gain = 0
        for (let m = 0; m < axes.length; m++) {
          if (m !== k && pick[m] !== -1) {
            const id =
              m < k ? pairId(m, pick[m], k, v) : pairId(k, v, m, pick[m])
            gain += uncovered.has(id) ? 1 : 0
          }
        }
        if (gain > bestGain) {
          best = v
          bestGain = gain
        }
      }
      pick[k] = best
    }
    for (let m = 0; m < axes.length; m++) {
      for (let n = m + 1; n < axes.length; n++) {
        uncovered.delete(pairId(m, pick[m], n, pick[n]))
      }
    }
    rows.push(
      Object.fromEntries(axes.map(([key, list], k) => [key, list[pick[k]]]))
    )
  }
  return rows
}

const rowsOf = (def: V2Def) => {
  const axes = axesOf(def)
  const rows: V2Props[] = []
  const size = axes.reduce((n, [, list]) => n * list.length, 1)
  if (size <= FULL_PRODUCT_LIMIT) {
    rows.push(...product(axes))
  } else {
    rows.push(...pairwise(axes))
    // 每组 compound 条件键的全组合 (其余轴不传, 落在默认值上); 其余轴也变化的组合由离线脚本覆盖
    const keySets = new Set(
      conditionEntries(def).map((conditions) =>
        JSON.stringify(Object.keys(conditions).sort())
      )
    )
    for (const keySet of keySets) {
      const keys = JSON.parse(keySet) as string[]
      rows.push(...product(axes.filter(([key]) => keys.includes(key))))
    }
  }
  for (const [key] of axes) {
    rows.push({ [key]: null })
  }
  const seen = new Set<string>()
  return rows.filter((row) => {
    const key = rowKey(row)
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

// 主题包的输出, 套上口味改写; 与引擎的输出同形 (无槽位是字符串, 有槽位是「槽位 → 类名」)
const upstream = (fn: TvFn, props: V2Props, flavors: readonly Flavor[]) => {
  const out = fn(props)
  return new Map<Flavor, V2Resolved>(
    flavors.map((flavor) => {
      if (typeof out === 'string' || out === undefined) {
        return [flavor, flavorClasses(out ?? '', flavor)]
      }
      return [
        flavor,
        Object.fromEntries(
          Object.entries(out).map(([slot, call]) => [
            slot,
            flavorClasses(call() ?? '', flavor)
          ])
        )
      ]
    })
  )
}

// ---------- 刻度换名的取值核对 ----------

const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url))

type LoadModule = NonNullable<
  NonNullable<Parameters<typeof compile>[1]>['loadModule']
>
type LoadedModule = Awaited<ReturnType<LoadModule>>['module']

// 经站点真正的样式入口 styles/tailwind.css 编译 (它 @plugin 了 v2 插件 styles/hero.ts, 也带着站点自己的
// @theme), 产出这些类的 CSS。只编译传入的类, 不扫描源码
const compileThroughSiteEntry = async (candidates: readonly string[]) => {
  const entry = path.join(repoRoot, 'styles/tailwind.css')
  const { build } = await compile(fs.readFileSync(entry, 'utf-8'), {
    base: path.dirname(entry),
    from: entry,
    loadStylesheet: async (id, base) => {
      const file =
        id === 'tailwindcss'
          ? path.join(repoRoot, 'node_modules/tailwindcss/index.css')
          : path.resolve(base, id)
      return {
        path: file,
        base: path.dirname(file),
        content: fs.readFileSync(file, 'utf-8')
      }
    },
    loadModule: async (id, base) => {
      const file = path.resolve(base, id)
      const mod = (await import(pathToFileURL(file).href)) as {
        default: LoadedModule
      }
      return { path: file, base: path.dirname(file), module: mod.default }
    }
  })
  return build([...candidates])
}

// 一个类的规则: 属性 → 原样的值 (类名里的括号等在选择器里带反斜杠转义)
const declarationsOf = (css: string, className: string) => {
  const head = `.${className.replace(/[^\w-]/g, '\\$&')} {`
  const at = css.indexOf(head)
  if (at < 0) {
    throw new Error(`编译结果里没有 .${className}`)
  }
  const body = css.slice(at + head.length, css.indexOf('}', at))
  return new Map(
    body
      .split(';')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const colon = line.indexOf(':')
        return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
      })
  )
}

// 编译结果里的自定义属性定义 (主题变量与 v2 插件的 --heroui-*); 同名多处定义 (亮 / 暗主题) 时
// 取值必须一致, 否则不能按一个值比较
const customPropertiesOf = (css: string) => {
  const defs = new Map<string, Set<string>>()
  for (const [, name, value] of css.matchAll(/(--[\w-]+):\s*([^;{}]+);/g)) {
    defs.set(name, (defs.get(name) ?? new Set()).add(value.trim()))
  }
  return defs
}

// 把 var() 换成定义的值; --tw-* 是逐元素的状态变量 (如 leading-* 设的 --tw-leading), 不当成定义,
// 取 var() 的回落值
const resolveVars = (value: string, defs: Map<string, Set<string>>) => {
  let out = value
  for (let round = 0; out.includes('var(') && round < 20; round++) {
    out = out.replace(
      /var\((--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/,
      (_whole, name: string, fallback?: string) => {
        const values = name.startsWith('--tw-') ? undefined : defs.get(name)
        if (values) {
          expect([...values], `${name} 有多个取值`).toHaveLength(1)
          return [...values][0]
        }
        return fallback ?? ''
      }
    )
  }
  return out.trim()
}

const round4 = (value: number) => String(Math.round(value * 10000) / 10000)

// 数值写法归一: calc(a / b) 算出来, % 化成小数, .5 与 0.5 同形; rem 与 px 只在 toPx 时才互换
const canonical = (value: string, remToPx = false) =>
  value
    .replace(/calc\(\s*([\d.]+)\s*\/\s*([\d.]+)\s*\)/g, (_whole, a, b) =>
      round4(Number(a) / Number(b))
    )
    .replace(/(\d*\.?\d+)(rem|px|%)?/g, (_whole, n: string, unit?: string) => {
      const x = Number(n)
      if (unit === '%') {
        return round4(x / 100)
      }
      if (unit === 'rem') {
        return remToPx ? `${round4(x * 16)}px` : `${round4(x)}rem`
      }
      return `${round4(x)}${unit ?? ''}`
    })

// 行高按元素自身算出的 px: 无单位的比值乘以字号 (根字号按 16px)
const lineHeightPx = (lineHeight: string, fontSize: string) => {
  const px = (value: string) =>
    Number(canonical(value, true).replace(/px$/, ''))
  return /(rem|px)$/.test(lineHeight)
    ? px(lineHeight)
    : Number(canonical(lineHeight)) * px(fontSize)
}

// 主题包里被 toStockScale 换掉的全部工具类名 (含带角的 rounded-t-{small} 等), 加上表里的基本对
const scalePairs = () => {
  const names = new Set<string>(V2_STOCK_SCALE.map(([v2]) => v2))
  const walk = (value: unknown) => {
    if (typeof value === 'string') {
      for (const token of value.split(/\s+/).filter(Boolean)) {
        const utility = splitToken(token)[2]
        if (toStockScale(utility) !== utility) {
          names.add(utility)
        }
      }
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(walk)
    }
  }
  for (const { themeName } of TABLES) {
    const fn = tvOf(themeName)
    walk([
      fn.base,
      fn.slots,
      fn.variants,
      fn.compoundVariants,
      fn.compoundSlots
    ])
  }
  return [...names].sort().map((v2) => [v2, toStockScale(v2)] as const)
}

const replayGroups = () => {
  const groups = new Map<string, TableEntry[]>()
  const seenDefs = new Set<V2Def>()
  for (const entry of TABLES) {
    if (seenDefs.has(entry.def)) {
      continue
    }
    seenDefs.add(entry.def)
    const fn = tvOf(entry.themeName)
    const owner =
      [...groups.keys()].find((name) => tvOf(name) === fn) ?? entry.themeName
    groups.set(owner, [...(groups.get(owner) ?? []), entry])
  }
  return groups
}

// 默认配置的 tailwind-merge 会删掉的类 (「表.槽位: 类」), 理由见下面的 describe
const KNOWN_DEFAULT_MERGE_DROPS = new Set(
  ['default', 'primary', 'secondary', 'success', 'warning', 'danger'].map(
    (color) => `v2Progress.indicator: bg-stripe-gradient-${color}`
  )
)

describe('v2 主题表 (过渡期: 对照 @heroui/theme 2.4.19)', () => {
  it('目录里的 *.gen.ts 都登记在 MODULES, 导出名都合约定', () => {
    const dir = fileURLToPath(new URL('../', import.meta.url))
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.gen.ts'))
      .map((name) => name.slice(0, -'.gen.ts'.length))
      .sort()
    expect(files).toEqual(Object.keys(MODULES).sort())
    expect(TABLES.length).toBeGreaterThan(0)
  })

  it('冻结的表与主题包现在的 tv() 定义逐项相同', () => {
    for (const { exportName, themeName, flavor, def } of TABLES) {
      expect(
        JSON.parse(JSON.stringify(def)),
        `${exportName} 与 ${themeName} (${flavor}) 的冻结结果不同`
      ).toStrictEqual(freeze(tvOf(themeName), flavor))
    }
  })

  it('固定类名串 linkAnchorClasses 与主题包相同', () => {
    expect(link.v2LinkAnchorClasses).toBe(
      flavorClasses(themeExports.linkAnchorClasses as string, 'v2')
    )
  })

  it('合并配置与主题包的 twMergeConfig 相同', () => {
    expect(v2TwMergeConfig).toStrictEqual(theme.twMergeConfig)
  })

  // scale.ts 的每一对 (连同主题包里出现的带边 / 角的圆角) 经站点的样式入口编译, 比较声明。变量写法
  // 的声明必须逐字相同; 已知的一处写法差异 (行高, 见 scale.ts) 在这里钉住: 变了要先判断换名还成不成立
  it('刻度换名: 每一对在 v2 插件里取值相同, 变量写法逐字相同, 写法差异只有行高', async () => {
    const pairs = scalePairs()
    const css = await compileThroughSiteEntry(pairs.flat())
    const defs = customPropertiesOf(css)
    for (const [v2, stock] of pairs) {
      const a = declarationsOf(css, v2)
      const b = declarationsOf(css, stock)
      expect([...a.keys()], `${v2} / ${stock} 的属性`).toEqual([...b.keys()])
      for (const [property, rawA] of a) {
        const rawB = b.get(property) ?? ''
        const where = `${v2} / ${stock} 的 ${property}`
        if (stock.includes('(--')) {
          // 变量写法 (圆角、阴影, 含带边 / 角的圆角) 与 v2 插件的规则是同一条变量声明
          expect(rawB, where).toBe(rawA)
          continue
        }
        if (rawA === rawB) {
          continue
        }
        const valueA = resolveVars(rawA, defs)
        const valueB = resolveVars(rawB, defs)
        if (property === 'line-height') {
          // 唯一的写法差异: v2 写绝对值且不读 --tw-leading; 自带名写比值, leading-* 优先
          expect(rawA, where).not.toContain('--tw-leading')
          expect(rawB, where).toContain('var(--tw-leading,')
          expect(valueA, where).toMatch(/rem$/)
          expect(valueB, where).not.toMatch(/(rem|px)$/)
          expect(
            lineHeightPx(valueA, resolveVars(a.get('font-size') ?? '', defs)),
            where
          ).toBeCloseTo(
            lineHeightPx(valueB, resolveVars(b.get('font-size') ?? '', defs)),
            2
          )
        } else {
          expect(canonical(valueA), where).toBe(canonical(valueB))
        }
      }
    }
    expect(pairs.length).toBeGreaterThan(V2_STOCK_SCALE.length)
  })

  // 调用点的类经 v2 的合并配置与表里的类合并: 换名前后必须落在同一组 (互相盖掉), 调用点的覆盖才与
  // v2 一样生效。backdrop-opacity-{disabled} 是已知的例外 (见 scale.ts)
  it('刻度换名: 每一对在 v2 合并配置里同组, 只有 backdrop-opacity-{disabled} 原来不认得', () => {
    for (const [v2, stock] of scalePairs()) {
      if (stock === 'backdrop-opacity-50') {
        const callSite = [stock.slice(0, -'-50'.length), '100'].join('-')
        expect(v2TwMerge(`${v2} ${stock}`)).toBe(`${v2} ${stock}`)
        expect(v2TwMerge(`${stock} ${callSite}`)).toBe(callSite)
        continue
      }
      expect(v2TwMerge(`${v2} ${stock}`), `${v2} / ${stock}`).toBe(stock)
      expect(v2TwMerge(`${stock} ${v2}`), `${stock} / ${v2}`).toBe(v2)
    }
  })

  // 同一个主题函数的各口味共用一组组合; 同一个对象 (改名再导出、与 v2 口味相同的 rac 口味) 只算一次
  describe('回放: 引擎的解析结果与主题包 tv() 的输出逐字相同', () => {
    for (const [themeName, entries] of replayGroups()) {
      const label = entries.map((entry) => entry.exportName).join(' / ')
      // 最慢的一组 (select, 两种口味) 本机约 0.5 秒; 本机速度会整体变慢数倍, 给足余量
      it(label, { timeout: 30_000 }, () => {
        const fn = tvOf(themeName)
        const mismatches: string[] = []
        for (const props of rowsOf(entries[0].def)) {
          const expected = upstream(
            fn,
            props,
            entries.map((entry) => entry.flavor)
          )
          for (const { exportName, flavor, def } of entries) {
            const actual = JSON.stringify(resolveV2(def, props, v2TwMerge))
            const wanted = JSON.stringify(expected.get(flavor))
            if (actual !== wanted) {
              mismatches.push(
                `${exportName} ${JSON.stringify(props)}\n  引擎 ${actual}\n  上游 ${wanted}`
              )
            }
          }
        }
        expect(mismatches.slice(0, 5)).toEqual([])
        expect(mismatches.length).toBe(0)
      })
    }
  })

  // 表也可能经 v3 的 tailwind-variants 合并 (默认配置的 tailwind-merge): 引擎解析出的每个槽位再用
  // 默认配置合并一次, 一个类都不能少。组合与回放相同。
  // 已知的例外逐条登记在 KNOWN_DEFAULT_MERGE_DROPS, 两个方向都核对 (多删了的、登记了却不再删的都变红):
  // progress 的条纹 (isStriped)。默认配置把 bg-stripe-gradient-* 与随后的 bg-stripe-{size} 都当成背景色,
  // 只留后一个; v2 的合并配置把前者登记成背景图, 两个都留。本仓库没有调用点传 isStriped, progress
  // 也不是浮层。要零例外, 可以把 6 个 bg-stripe-gradient-* 改写成取值相同的任意值
  // (方括号里写 linear-gradient(45deg, …) 的 bg 任意值, 每个约 220 字符);
  // bg-stripe-{size} 不能改写成 bg-size 的任意值: 它在本应用的 Tailwind 4 下不产出规则 (主题包写在
  // backgroundSize 键里, 没有对应的工具类), 唯一的作用是让 v2 的合并配置把它当成背景色、删掉前面的
  // bg-{color}; 改写之后条纹尺寸生效、bg-{color} 也留下来, 与 v2 的渲染不同
  describe('默认配置的 tailwind-merge 不删引擎解析出的类', () => {
    for (const [, entries] of replayGroups()) {
      const label = entries.map((entry) => entry.exportName).join(' / ')
      it(label, { timeout: 30_000 }, () => {
        // 合并结果必须与原串逐字相同, 只许少掉登记过的类
        const failures = new Map<string, string>()
        const seenKnown = new Set<string>()
        for (const props of rowsOf(entries[0].def)) {
          for (const { exportName, def } of entries) {
            const out = resolveV2(def, props, v2TwMerge)
            const slots = typeof out === 'string' ? { '': out } : out
            for (const [slot, classes] of Object.entries(slots)) {
              const merged = twMerge(classes)
              if (merged === classes) {
                continue
              }
              const at = `${exportName}.${slot || 'base'}`
              const tokens = classes.split(' ')
              const known = tokens.filter((token) =>
                KNOWN_DEFAULT_MERGE_DROPS.has(`${at}: ${token}`)
              )
              known.forEach((token) => seenKnown.add(`${at}: ${token}`))
              const expected = tokens
                .filter((token) => !known.includes(token))
                .join(' ')
              const kept = new Set(merged.split(' '))
              const lost = tokens.filter((token) => !kept.has(token))
              const key = `${at}: ${lost.length ? `少了 ${lost.join(' ')}` : `变成 ${merged}`}`
              if (merged !== expected && !failures.has(key)) {
                failures.set(key, JSON.stringify(props))
              }
            }
          }
        }
        expect([...failures]).toEqual([])
        expect(
          [...KNOWN_DEFAULT_MERGE_DROPS].filter(
            (key) =>
              entries.some(({ exportName }) =>
                key.startsWith(`${exportName}.`)
              ) && !seenKnown.has(key)
          )
        ).toEqual([])
      })
    }
  })
})
