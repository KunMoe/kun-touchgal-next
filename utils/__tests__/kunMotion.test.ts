import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  KUN_REDUCED_MOTION_QUERY,
  kunPrefersReducedMotion,
  kunScrollBehavior,
  subscribeKunReducedMotion
} from '../kunMotion'

const stubPreference = (reduce: boolean) => {
  const matchMedia = vi.fn((query: string) => ({
    matches: query === KUN_REDUCED_MOTION_QUERY && reduce
  }))
  vi.stubGlobal('window', { matchMedia })
  return matchMedia
}

describe('kunMotion', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('服务端没有 window: 按不减少算, 滚动取 smooth', () => {
    expect(kunPrefersReducedMotion()).toBe(false)
    expect(kunScrollBehavior()).toBe('smooth')
  })

  it('用户要求减少动态效果: 滚动取 auto (瞬时)', () => {
    const matchMedia = stubPreference(true)
    expect(kunPrefersReducedMotion()).toBe(true)
    expect(kunScrollBehavior()).toBe('auto')
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
  })

  it('没有要求减少: 滚动取 smooth', () => {
    stubPreference(false)
    expect(kunPrefersReducedMotion()).toBe(false)
    expect(kunScrollBehavior()).toBe('smooth')
  })

  it('每次调用现读, 不缓存: 偏好中途改了下一次就跟上', () => {
    stubPreference(false)
    expect(kunScrollBehavior()).toBe('smooth')
    stubPreference(true)
    expect(kunScrollBehavior()).toBe('auto')
  })

  it('订阅: 监听这条查询的 change, 退订摘掉的是同一个回调', () => {
    const addEventListener = vi.fn()
    const removeEventListener = vi.fn()
    const matchMedia = vi.fn(() => ({ addEventListener, removeEventListener }))
    vi.stubGlobal('window', { matchMedia })
    const onChange = () => undefined

    const unsubscribe = subscribeKunReducedMotion(onChange)
    expect(matchMedia).toHaveBeenCalledWith(KUN_REDUCED_MOTION_QUERY)
    expect(addEventListener).toHaveBeenCalledWith('change', onChange)
    expect(removeEventListener).not.toHaveBeenCalled()

    unsubscribe()
    expect(removeEventListener).toHaveBeenCalledWith('change', onChange)
  })
})
