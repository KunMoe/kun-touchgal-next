import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 没有 DOM 测试层: 客户端那一半 (命中时同步渲染、没到时先 fallback 再换、没取到时换成 failed) 由浏览器
// 冒烟量。这里记下 kunLazy 交给 useSyncExternalStore 的三个函数, 直接测 React 读到的那份 store
const { stores } = vi.hoisted(() => ({ stores: [] as unknown[][] }))
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useSyncExternalStore: (
      ...args: Parameters<typeof actual.useSyncExternalStore>
    ) => {
      stores.push(args)
      return actual.useSyncExternalStore(...args)
    }
  }
})

import { kunLazy, kunPreloadIntentProps } from '../kunLazy'
import {
  kunLazyDialogFailed,
  kunLazyDialogFailureStep
} from '../kunLazyDialogFailed'

interface CardProps {
  name: string
}

const Card = ({ name }: CardProps) => createElement('p', null, `真组件 ${name}`)

const failed = () => createElement('b', null, '没取到')

beforeEach(() => {
  stores.length = 0
})

describe('kunLazy 的加载', () => {
  it('并发的 preload 只调一次 load, 到了之后不再调', async () => {
    const load = vi.fn(() => Promise.resolve(Card))
    const Lazy = kunLazy(load, { failed })

    await expect(
      Promise.all([Lazy.preload(), Lazy.preload(), Lazy.preload()])
    ).resolves.toEqual([true, true, true])
    expect(load).toHaveBeenCalledTimes(1)

    await expect(Lazy.preload()).resolves.toBe(true)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('失败的 preload 不 reject 也不记住, 下一次调用重新取', async () => {
    const load = vi
      .fn<() => Promise<typeof Card>>()
      .mockRejectedValueOnce(new Error('分块取不到'))
      .mockResolvedValueOnce(Card)
    const Lazy = kunLazy(load, { failed })

    await expect(Lazy.preload()).resolves.toBe(false)
    await expect(Lazy.preload()).resolves.toBe(true)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('load 同步抛错也只是一次失败', async () => {
    const load = vi.fn((): Promise<typeof Card> => {
      throw new Error('同步抛错')
    })
    const Lazy = kunLazy(load, { failed })

    await expect(Lazy.preload()).resolves.toBe(false)
    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('kunLazy 的渲染', () => {
  it('服务端恒为 fallback, 模块已经到了也一样 (等价于 ssr: false)', async () => {
    const Lazy = kunLazy(() => Promise.resolve(Card), {
      fallback: createElement('i', null, '占位'),
      failed
    })

    expect(renderToString(createElement(Lazy, { name: '甲' }))).toContain(
      '<i>占位</i>'
    )
    await Lazy.preload()
    const html = renderToString(createElement(Lazy, { name: '甲' }))
    expect(html).toContain('<i>占位</i>')
    expect(html).not.toContain('真组件')
  })

  it('fallback 写成函数时拿到与真组件相同的 props', () => {
    const Lazy = kunLazy(() => Promise.resolve(Card), {
      fallback: ({ name }) => createElement('i', null, `占位 ${name}`),
      failed
    })

    expect(renderToString(createElement(Lazy, { name: '乙' }))).toContain(
      '<i>占位 乙</i>'
    )
  })

  it('不写 fallback 时什么都不画', () => {
    const Lazy = kunLazy(() => Promise.resolve(Card), { failed })

    expect(renderToString(createElement(Lazy, { name: '丙' }))).not.toContain(
      '<p>'
    )
  })

  it('渲染读的是持有者: 分块到了通知订阅者, 客户端快照换成真组件, 服务端快照恒为 null', async () => {
    const Lazy = kunLazy(() => Promise.resolve(Card), { failed })
    renderToString(createElement(Lazy, { name: '丁' }))
    expect(stores).toHaveLength(1)
    const [subscribe, getSnapshot, getServerSnapshot] = stores[0] as [
      (listener: () => void) => () => void,
      () => unknown,
      () => unknown
    ]

    const kept = vi.fn()
    const dropped = vi.fn()
    subscribe(kept)
    subscribe(dropped)()
    expect(getSnapshot()).toBeNull()

    await Lazy.preload()
    expect(kept).toHaveBeenCalledTimes(1)
    expect(dropped).not.toHaveBeenCalled()
    expect(getSnapshot()).toBe(Card)
    expect(getServerSnapshot()).toBeNull()
  })

  it('加载失败不通知订阅者, 快照仍是 null', async () => {
    const Lazy = kunLazy(
      (): Promise<typeof Card> => Promise.reject(new Error()),
      { failed }
    )
    renderToString(createElement(Lazy, { name: '戊' }))
    const [subscribe, getSnapshot] = stores[0] as [
      (listener: () => void) => () => void,
      () => unknown
    ]
    const listener = vi.fn()
    subscribe(listener)

    await Lazy.preload()
    expect(listener).not.toHaveBeenCalled()
    expect(getSnapshot()).toBeNull()
  })
})

describe('kunLazy 的失败界面', () => {
  // 失败只在客户端的 effect 里才知道: 服务端与第一遍渲染从不调 failed
  it('渲染时不调 failed, 也不把失败抛出来', async () => {
    const onFailed = vi.fn(failed)
    const Lazy = kunLazy(
      (): Promise<typeof Card> => Promise.reject(new Error('分块取不到')),
      { fallback: createElement('i', null, '占位'), failed: onFailed }
    )

    await Lazy.preload()
    expect(renderToString(createElement(Lazy, { name: '己' }))).toContain(
      '<i>占位</i>'
    )
    expect(onFailed).not.toHaveBeenCalled()
  })
})

describe('kunLazyDialogFailed', () => {
  it.each([
    // 开着的时候失败的: 报一次、关回去
    [null, true, 'report'],
    // 关着的时候才知道失败 (父组件已经把弹窗关了): 不打扰, 下次打开再取
    [null, false, null],
    // 报过了 (StrictMode 的第二遍、父组件还没来得及关): 不再报
    [true, true, null],
    [true, false, null],
    // 关回去之后又被打开: 重新取
    [false, true, 'retry'],
    [false, false, null]
  ] as const)('上一遍 %s、这一遍 %s 时 %s', (previous, isOpen, step) => {
    expect(kunLazyDialogFailureStep(previous, isOpen)).toBe(step)
  })

  it('props 里没有 isOpen 的站点, 挂着就算开着', () => {
    const onClose = vi.fn()
    const retry = vi.fn()

    expect(kunLazyDialogFailed({ onClose }, retry).props).toEqual({
      isOpen: true,
      onClose,
      retry
    })
    expect(
      kunLazyDialogFailed({ isOpen: false, onClose }, retry).props
    ).toMatchObject({ isOpen: false })
  })

  it('失败界面什么都不画', () => {
    expect(
      renderToString(kunLazyDialogFailed({ onClose: () => {} }, () => {}))
    ).toBe('')
  })
})

describe('kunPreloadIntentProps', () => {
  it('指针移入与聚焦都预取, 处理函数不把 Promise 交给调用方', () => {
    const preload = vi.fn(() => Promise.resolve(true))
    const props = kunPreloadIntentProps({ preload })

    expect(props.onPointerEnter()).toBeUndefined()
    expect(props.onFocus()).toBeUndefined()
    expect(preload).toHaveBeenCalledTimes(2)
  })
})
