import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { buttons } = vi.hoisted(() => ({
  buttons: [] as { children?: unknown; onPress?: () => void }[]
}))

// react-dom/server 给的 startTransition 一调用就抛错, 换成当场执行
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useTransition: () => [false, (action: () => void) => action()]
}))
vi.mock('@bprogress/next/app', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() })
}))
vi.mock('~/components/ui/Button', () => ({
  KunButton: (props: { children?: unknown; onPress?: () => void }) => {
    buttons.push(props)
    return null
  }
}))

import RouteError from '~/app/error'
import { ErrorComponent } from '~/components/error/ErrorComponent'

const findRetryButton = () =>
  buttons.find((button) => button.children === '重试')

beforeEach(() => {
  buttons.length = 0
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('app/error', () => {
  it('「重试」接的是 retry (重新取数), 不是只清掉错误的 reset', () => {
    const retry = vi.fn()
    const reset = vi.fn()
    // Next 的错误边界两个都传 (next/dist/client/components/error-boundary.js)
    const props = { error: new Error('boom'), retry, reset }
    renderToString(createElement(RouteError, props))

    findRetryButton()?.onPress?.()

    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })

  // React.lazy 记住了分块的失败, retry 重新渲染抛的还是同一个错: 网络恢复之后「重试」照样无效
  it('分块没取到时「重试」刷新整页, 错误卡不显示分块地址', () => {
    const retry = vi.fn()
    const reload = vi.fn()
    const error = new Error('Failed to load chunk /_next/static/chunks/a.js')
    error.name = 'ChunkLoadError'
    const html = renderToString(createElement(RouteError, { error, retry }))

    vi.stubGlobal('window', { location: { reload } })
    findRetryButton()?.onPress?.()

    expect(reload).toHaveBeenCalledTimes(1)
    expect(retry).not.toHaveBeenCalled()
    expect(html).toContain('页面资源加载失败, 请重试')
    expect(html).not.toContain('/_next/static')
  })

  it('页面自己渲染的错误卡没有 retry, 不显示「重试」', () => {
    renderToString(createElement(ErrorComponent, { error: '未找到公司' }))

    expect(buttons).toHaveLength(2)
    expect(findRetryButton()).toBeUndefined()
  })
})
