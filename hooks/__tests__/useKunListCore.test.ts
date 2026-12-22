import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KunListPage, KunListQuery } from '~/utils/list/kunListMachine'

// 没有 DOM 测试层: 用服务端渲染器跑真的 hook, 每渲染一次就是挂载一次。它不执行 effect,
// 这里就地执行, 先后与浏览器里相同 (初始状态先算, effect 在后)
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
  useEffectEvent: <T>(callback: T) => callback
}))

import { useKunListCore } from '../useKunListCore'

interface Row {
  id: number
}

const fetchPage = vi.fn((_query: KunListQuery) => new Promise<never>(() => {}))
const payload = (): KunListPage<Row> => ({ items: [{ id: 1 }], total: 1 })

const mount = (initial: KunListPage<Row>, refreshOnRestore?: boolean) => {
  const Host = () => {
    const { list } = useKunListCore<Row, KunListQuery>({
      query: { page: 1, limit: 30 },
      initial,
      refreshOnRestore,
      getId: (item) => item.id,
      fetchPage
    })
    return createElement('p', null, `${list.status} ${list.items.length}`)
  }
  return renderToStaticMarkup(createElement(Host))
}

beforeEach(() => {
  fetchPage.mockClear()
})

describe('useKunListCore 的 refreshOnRestore', () => {
  it('新进入页面不请求 (#85); 同一份首屏载荷再次挂载时先显示它, 并重取一次', () => {
    const initial = payload()
    expect(mount(initial, true)).toBe('<p>ready 1</p>')
    expect(fetchPage).not.toHaveBeenCalled()

    // 后退时宿主拿到的 initial 是新包的一层, 里面的 items 还是同一个数组
    expect(mount({ ...initial }, true)).toBe('<p>ready 1</p>')
    expect(fetchPage.mock.calls).toEqual([[{ page: 1, limit: 30 }]])
  })

  it('再次进入拿到的是新载荷, 内容相同也不请求', () => {
    mount(payload(), true)
    mount(payload(), true)
    expect(fetchPage).not.toHaveBeenCalled()
  })

  it('没开的列表照旧不请求', () => {
    const initial = payload()
    mount(initial)
    mount(initial)
    expect(fetchPage).not.toHaveBeenCalled()
  })
})
