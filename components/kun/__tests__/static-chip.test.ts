import { createElement } from 'react'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { v2Slots } from '~/components/ui/v2/engine'
import { v2Chip } from '~/components/ui/v2/chip.gen'
import { toStockScale } from '~/components/ui/v2/scale'
import { describe, expect, it } from 'vitest'
import {
  KUN_STATIC_CHIP_COLOR_CLASS,
  KUN_STATIC_CHIP_SIZE_CLASS,
  KunStaticChip
} from '../StaticChip'
import type { KunStaticChipColor, KunStaticChipSize } from '../StaticChip'

// C34: 列表卡片的徽章从 HeroUI Chip 换成静态 span 后, 类名逐字取自
// @heroui/theme 的 chip({ variant: 'flat' }) 输出。站点的 Chip 改由 components/ui 自己实现之后,
// 比对的基准换成它读的同一张冻结表 (v2Chip)。主题包已删, 这张表 (裁到调用点传得出的取值, flat 与这里的
// 六种颜色、三种尺寸都在其中) 就是唯一的来源; 裁表时去掉 flat 的话, 这里的取值先编译不过。
// 两边任一处的色板或尺寸变了这里都会红, 届时同步更新 StaticChip 的表而不是放宽断言。
// 冻结表里的字号已换成 Tailwind 自带名 (scale.ts), StaticChip 仍写 v2 名, 比对前经同一张换名表对齐
// 「三个列表卡片文件不导入 components/ui/Chip」由 lint 的 kun/inv-ui-04 守着 (别名与相对路径都认)

// createElement 的 children 必须走第三个参数 (react/no-children-prop), 断言绕过必填校验
type ChipProps = ComponentProps<typeof KunStaticChip>

const colors = Object.keys(KUN_STATIC_CHIP_COLOR_CLASS) as KunStaticChipColor[]
const sizes = Object.keys(KUN_STATIC_CHIP_SIZE_CLASS) as KunStaticChipSize[]

const tokens = (classNames: string) => classNames.split(' ').filter(Boolean)

const paddingX = (classNames: string) =>
  Number(
    tokens(classNames)
      .find((token) => /^px-\d+$/.test(token))
      ?.slice(3)
  )

describe('KunStaticChip 与 flat Chip 的色板一致', () => {
  it.each(colors)('%s 的颜色 token 与冻结表的输出逐一相同', (color) => {
    const slots = v2Slots(v2Chip, { variant: 'flat', color, size: 'sm' })
    const heroColorTokens = tokens(slots.base).filter((token) =>
      /^(bg-|text-[a-z]+-\d|dark:)/.test(token)
    )

    expect(tokens(KUN_STATIC_CHIP_COLOR_CLASS[color]).sort()).toEqual(
      heroColorTokens.sort()
    )
  })
})

describe('KunStaticChip 与 flat Chip 的尺寸一致', () => {
  it.each(sizes)('%s 的高度、字号与合并后的水平内边距相同', (size) => {
    const slots = v2Slots(v2Chip, { variant: 'flat', color: 'primary', size })
    const base = slots.base
    const height = tokens(base).find((token) => /^h-\d+$/.test(token))
    const fontSize = tokens(base).find((token) =>
      /^text-(xs|sm|base|lg)$/.test(token)
    )
    // Chip 是 base 与 content 两层 padding, 静态版单层, 数值相加
    const mergedPaddingX = paddingX(base) + paddingX(slots.content)

    expect(fontSize).toBeDefined()
    expect(
      tokens(KUN_STATIC_CHIP_SIZE_CLASS[size]).map(toStockScale).join(' ')
    ).toBe(`${height} px-${mergedPaddingX} ${fontSize}`)
  })
})

describe('KunStaticChip 渲染', () => {
  it('输出单个 span, 默认 md / default, 附加 className 追加在末尾', () => {
    const html = renderToStaticMarkup(
      createElement(
        KunStaticChip,
        { size: 'sm', color: 'primary', className: 'shrink-0' } as ChipProps,
        '简体中文'
      )
    )

    expect(html).toBe(
      '<span class="inline-flex max-w-fit min-w-min items-center whitespace-nowrap rounded-full font-normal h-6 px-2 text-tiny bg-primary/20 text-primary-600 shrink-0">简体中文</span>'
    )
    expect(
      renderToStaticMarkup(
        createElement(KunStaticChip, {} as ChipProps, '1.2 GB')
      )
    ).toContain('h-7 px-3 text-small bg-default/40 text-default-700"')
  })
})
