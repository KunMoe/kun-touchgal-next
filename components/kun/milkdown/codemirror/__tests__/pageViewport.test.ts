import { describe, expect, it } from 'vitest'
import { kunPinBottomShift, kunTopBarCover } from '../pageViewport'

describe('kunTopBarCover', () => {
  it('贴着视口顶边的顶栏: 盖到它的底边', () => {
    expect(kunTopBarCover({ top: 0, bottom: 64 }, 813)).toBe(64)
  })

  it('顶边已移出视口的横栏只算露出来的部分', () => {
    expect(kunTopBarCover({ top: -20, bottom: 44 }, 813)).toBe(44)
  })

  it('没有贴着顶边 (视口里往下排的元素) 不算', () => {
    expect(kunTopBarCover({ top: 10, bottom: 74 }, 813)).toBeNull()
  })

  it('整个移出视口的不算', () => {
    expect(kunTopBarCover({ top: -64, bottom: 0 }, 813)).toBeNull()
  })

  it('整屏的遮罩 (弹窗的背板) 不算', () => {
    expect(kunTopBarCover({ top: 0, bottom: 813 }, 813)).toBeNull()
    expect(kunTopBarCover({ top: 0, bottom: 407 }, 813)).toBeNull()
  })
})

describe('kunPinBottomShift', () => {
  // 编辑器顶边在 100, 视口底边在 813, 面板高 65
  it('面板在视口里: 不移', () => {
    expect(kunPinBottomShift({ top: 500, bottom: 565 }, 100, 813)).toBe(0)
  })

  it('面板底边超出视口: 上移到底边贴住视口底边', () => {
    expect(kunPinBottomShift({ top: 5000, bottom: 5065 }, -4000, 813)).toBe(
      4252
    )
  })

  it('刚好贴住视口底边: 不移', () => {
    expect(kunPinBottomShift({ top: 748, bottom: 813 }, 100, 813)).toBe(0)
  })

  it('最多移到编辑器顶边 (编辑器整个在视口下方时随编辑器走)', () => {
    expect(kunPinBottomShift({ top: 11000, bottom: 11065 }, 1408, 813)).toBe(
      11000 - 1408
    )
  })

  it('不往下移', () => {
    expect(kunPinBottomShift({ top: 100, bottom: 165 }, 100, 813)).toBe(0)
  })
})
