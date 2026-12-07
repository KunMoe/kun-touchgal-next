import { describe, expect, it } from 'vitest'
import { kunTopBarCover } from '../pageViewport'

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
