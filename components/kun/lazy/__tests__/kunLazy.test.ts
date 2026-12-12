import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 没有 DOM 测试层: 客户端那一半 (命中时同步渲染、没到时先 fallback 再换) 由浏览器冒烟量。这里记下
// kunLazy 交给 useSyncExternalStore 的三个函数, 直接测 React 读到的那份 store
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

interface CardProps {
  name: string
}

const Card = ({ name }: CardProps) => createElement('p', null, `真组件 ${name}`)

beforeEach(() => {
  stores.length = 0
})

describe('kunLazy 的加载', () => {
  it('并发的 preload 只调一次 load, 到了之后不再调', async () => {
    const load = vi.fn(() => Promise.resolve(Card))
    const Lazy = kunLazy(load)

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
    const Lazy = kunLazy(load)

    await expect(Lazy.preload()).resolves.toBe(false)
    await expect(Lazy.preload()).resolves.toBe(true)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('load 同步抛错也只是一次失败', async () => {
    const load = vi.fn((): Promise<typeof Card> => {
      throw new Error('同步抛错')
    })
    const Lazy = kunLazy(load)

    await expect(Lazy.preload()).resolves.toBe(false)
    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('kunLazy 的渲染', () => {
  it('服务端恒为 fallback, 模块已经到了也一样 (等价于 ssr: false)', async () => {
    const Lazy = kunLazy(() => Promise.resolve(Card), {
      fallback: createElement('i', null, '占位')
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
      fallback: ({ name }) => createElement('i', null, `占位 ${name}`)
    })

    expect(renderToString(createElement(Lazy, { name: '乙' }))).toContain(
      '<i>占位 乙</i>'
    )
  })

  it('不写 fallback 时什么都不画', () => {
    const Lazy = kunLazy(() => Promise.resolve(Card))

    expect(renderToString(createElement(Lazy, { name: '丙' }))).not.toContain(
      '<p>'
    )
  })

  it('渲染读的是持有者: 分块到了通知订阅者, 客户端快照换成真组件, 服务端快照恒为 null', async () => {
    const Lazy = kunLazy(() => Promise.resolve(Card))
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
    const Lazy = kunLazy((): Promise<typeof Card> =>
      Promise.reject(new Error())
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

describe('kunPreloadIntentProps', () => {
  it('指针移入与聚焦都预取, 处理函数不把 Promise 交给调用方', () => {
    const preload = vi.fn(() => Promise.resolve(true))
    const props = kunPreloadIntentProps({ preload })

    expect(props.onPointerEnter()).toBeUndefined()
    expect(props.onFocus()).toBeUndefined()
    expect(preload).toHaveBeenCalledTimes(2)
  })
})
