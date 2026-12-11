import { describe, expect, it } from 'vitest'
import { arrowPlacement, toAriaPlacement, transformOrigin } from '../placement'
import type { KunPlacement } from '../placement'

// 期望值逐项抄自 HeroUI 2.8.1 的 @heroui/aria-utils 2.2.20 (toReactAriaPlacement、getArrowPlacement、
// getShouldUseAxisPlacement + getTransformOrigins) 与 PopoverContent 里 center 按 top 算的那一行

const ALL: KunPlacement[] = [
  'top',
  'bottom',
  'left',
  'right',
  'top-start',
  'top-end',
  'bottom-start',
  'bottom-end',
  'left-start',
  'left-end',
  'right-start',
  'right-end'
]

describe('toAriaPlacement', () => {
  it('12 个 v2 方位逐个换成 react-aria 的写法 (left-start 是 left top)', () => {
    expect(Object.fromEntries(ALL.map((p) => [p, toAriaPlacement(p)]))).toEqual(
      {
        top: 'top',
        bottom: 'bottom',
        left: 'left',
        right: 'right',
        'top-start': 'top start',
        'top-end': 'top end',
        'bottom-start': 'bottom start',
        'bottom-end': 'bottom end',
        'left-start': 'left top',
        'left-end': 'left bottom',
        'right-start': 'right top',
        'right-end': 'right bottom'
      }
    )
  })
})

describe('arrowPlacement', () => {
  it('react-aria 还没算出方位时不写', () => {
    expect(arrowPlacement(null, 'bottom-end')).toBeUndefined()
  })

  it('落地的轴加上要的对齐, 翻转之后对齐照留', () => {
    expect(arrowPlacement('bottom', 'bottom')).toBe('bottom')
    expect(arrowPlacement('bottom', 'bottom-end')).toBe('bottom-end')
    // 翻转了
    expect(arrowPlacement('top', 'bottom-end')).toBe('top-end')
    expect(arrowPlacement('top', 'bottom')).toBe('top')
    expect(arrowPlacement('right', 'left-start')).toBe('right-start')
  })
})

describe('transformOrigin', () => {
  it('react-aria 还没算出方位时不写', () => {
    expect(transformOrigin(null, 'bottom')).toBeUndefined()
  })

  it('没翻转: 按要的整个方位取原点', () => {
    expect(transformOrigin('bottom', 'bottom')).toBe('50% 0%')
    expect(transformOrigin('bottom', 'bottom-end')).toBe('100% 0%')
    expect(transformOrigin('bottom', 'bottom-start')).toBe('0% 0%')
    expect(transformOrigin('top', 'top')).toBe('50% 100%')
    expect(transformOrigin('top', 'top-start')).toBe('0% 100%')
    expect(transformOrigin('left', 'left')).toBe('100% 50%')
    expect(transformOrigin('left', 'left-start')).toBe('100% 0%')
    expect(transformOrigin('left', 'left-end')).toBe('100% 100%')
    expect(transformOrigin('right', 'right-start')).toBe('0% 0%')
    expect(transformOrigin('right', 'right-end')).toBe('0% 100%')
  })

  it('翻转了只按落地的轴取 (对齐回到居中), center 按 top 算', () => {
    expect(transformOrigin('top', 'bottom-end')).toBe('50% 100%')
    expect(transformOrigin('top', 'bottom')).toBe('50% 100%')
    expect(transformOrigin('right', 'left-start')).toBe('0% 50%')
    expect(transformOrigin('center', 'bottom-end')).toBe('50% 100%')
  })
})
