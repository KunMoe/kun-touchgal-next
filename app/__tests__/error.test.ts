import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

  it('页面自己渲染的错误卡没有 retry, 不显示「重试」', () => {
    renderToString(createElement(ErrorComponent, { error: '未找到公司' }))

    expect(buttons).toHaveLength(2)
    expect(findRetryButton()).toBeUndefined()
  })
})
