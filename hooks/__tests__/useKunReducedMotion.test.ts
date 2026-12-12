import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKunPrefersReducedMotion } from '../useKunReducedMotion'

const Probe = () =>
  createElement('p', null, useKunPrefersReducedMotion() ? 'reduce' : 'full')

describe('useKunPrefersReducedMotion', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // 服务端与水合那一次的取值必须相同, 否则开着偏好的访客水合对不上: 这里让 matchMedia 答「减少」,
  // 服务端渲染仍然得按「不减少」出
  it('服务端渲染恒按「不减少」出, 不读 matchMedia', () => {
    const matchMedia = vi.fn(() => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    }))
    vi.stubGlobal('window', { matchMedia })

    expect(renderToString(createElement(Probe))).toBe('<p>full</p>')
    expect(matchMedia).not.toHaveBeenCalled()
  })
})
