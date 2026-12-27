import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 没有 DOM 测试层, 而这里要的正是「同一个实例换了 path 再渲染一次」: 用一个只认这三个 hook 的小替身
// 跑它, 槽位按调用顺序认, effect 在渲染之后按依赖执行, 与 React 的先后相同
const react = vi.hoisted(() => {
  interface Slot {
    ref?: { current: unknown }
    deps?: readonly unknown[]
    cleanup?: (() => void) | void
  }
  let slots: Slot[] = []
  let cursor = 0
  let pending: (() => void)[] = []
  const nextSlot = () => (slots[cursor++] ??= {})
  return {
    useRef: (initial: unknown) => (nextSlot().ref ??= { current: initial }),
    useEffectEvent: <T extends (...args: never[]) => unknown>(callback: T) => {
      const ref = (nextSlot().ref ??= { current: callback })
      ref.current = callback
      return (...args: Parameters<T>) => (ref.current as T)(...args)
    },
    useEffect: (
      effect: () => (() => void) | void,
      deps: readonly unknown[]
    ) => {
      const slot = nextSlot()
      if (slot.deps?.every((dep, index) => Object.is(dep, deps[index]))) {
        return
      }
      slot.deps = deps
      pending.push(() => {
        slot.cleanup?.()
        slot.cleanup = effect()
      })
    },
    render: (component: () => void) => {
      cursor = 0
      component()
      pending.splice(0).forEach((run) => run())
    },
    unmount: () => {
      slots.forEach((slot) => slot.cleanup?.())
      slots = []
      pending = []
    }
  }
})

vi.mock('react', () => react)

import { useKunRefreshOnVisible } from '../useKunRefreshOnVisible'

const MINUTE = 60_000
const refresh = vi.fn()
let page: EventTarget & { visibilityState: DocumentVisibilityState }

const render = (path?: string, callback: () => void = refresh) =>
  react.render(() => useKunRefreshOnVisible(MINUTE, callback, path))

const switchTo = (state: DocumentVisibilityState) => {
  page.visibilityState = state
  page.dispatchEvent(new Event('visibilitychange'))
}
const leaveAndReturn = () => {
  switchTo('hidden')
  switchTo('visible')
}

beforeEach(() => {
  vi.useFakeTimers()
  refresh.mockReset()
  page = Object.assign(new EventTarget(), {
    visibilityState: 'visible' as DocumentVisibilityState
  })
  vi.stubGlobal('document', page)
})

afterEach(() => {
  react.unmount()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useKunRefreshOnVisible', () => {
  it('挂载时不取, 一直开在前台也不取', () => {
    render('/')
    vi.advanceTimersByTime(10 * MINUTE)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('切回来时距挂载满一个间隔才取, 切走的那一下不取', () => {
    render()
    vi.advanceTimersByTime(MINUTE - 1)
    leaveAndReturn()
    expect(refresh).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    switchTo('hidden')
    expect(refresh).not.toHaveBeenCalled()
    switchTo('visible')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('一个间隔内来回切多次只取一次', () => {
    render()
    vi.advanceTimersByTime(MINUTE)
    for (let i = 0; i < 5; i++) {
      leaveAndReturn()
      vi.advanceTimersByTime(MINUTE / 10)
    }
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('换页与切回来共用一个间隔', () => {
    render('/')
    render('/galgame')
    expect(refresh).not.toHaveBeenCalled()

    vi.advanceTimersByTime(MINUTE)
    render('/tag')
    expect(refresh).toHaveBeenCalledTimes(1)

    leaveAndReturn()
    render('/company')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('path 变成 undefined 不取, 离开之后再按间隔检查; 期间切回来照样取', () => {
    render('/')
    vi.advanceTimersByTime(MINUTE)
    render(undefined)
    expect(refresh).not.toHaveBeenCalled()

    leaveAndReturn()
    expect(refresh).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(MINUTE)
    render('/')
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('调的是最近一次渲染给的回调; 卸载之后不再响应', () => {
    const latest = vi.fn()
    render()
    render(undefined, latest)
    vi.advanceTimersByTime(MINUTE)
    leaveAndReturn()
    expect(refresh).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledTimes(1)

    react.unmount()
    vi.advanceTimersByTime(MINUTE)
    leaveAndReturn()
    expect(latest).toHaveBeenCalledTimes(1)
  })
})
